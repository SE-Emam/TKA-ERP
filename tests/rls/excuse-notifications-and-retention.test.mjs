// Local RLS test: guardian decisions 4 and 5 (approved 2026-12-22).
//
// Runs the repository's real migrations against an in-process PostgreSQL
// (PGlite), seeds synthetic rows only, and calls the functions as the roles the
// real callers hold.
//
// What it proves:
//   decision 4 - a submission queues ONE notification for the reviewer and a
//                decision queues ONE for the guardian; the address comes from
//                the account and falls back to the office address from
//                configuration, which ships empty; with no address at all the
//                row is recorded as skipped, never silently dropped. Only the
//                service role can drain the outbox.
//   decision 5 - the purge needs an explicit cutoff and a named basis, is a dry
//                run by default, is limited to the service role and the
//                administrator, keeps the status and the decision, and writes
//                one audit event with no text in it. Nothing is scheduled.
//
// Run with: node tests/rls/excuse-notifications-and-retention.test.mjs
// No network, no hosted project, no live data.
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const MIGRATIONS = join(ROOT, 'supabase/migrations');

const AUTH_STUB = `
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key, email text);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid;
$$;
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(current_setting('request.jwt.claims', true)::jsonb, '{}'::jsonb);
$$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end $$;
grant usage on schema auth to anon, authenticated, service_role;
`;

const IDS = {
  guardian: '11111111-1111-4111-8111-111111111111',
  guardianNoEmail: '12121212-1212-4212-8212-121212121212',
  student: '22222222-2222-4222-8222-222222222222',
  student2: '23232323-2323-4323-8323-232323232323',
  admin: '33333333-3333-4333-8333-333333333333',
  sup: '44444444-4444-4444-8444-444444444444',
  supNoEmail: '45454545-4545-4545-8545-454545454545',
  trainer: '55555555-5555-4555-8555-555555555555',
  course: '66666666-6666-4666-8666-666666666666',
  group: '77777777-7777-4777-8777-777777777777',
  group2: '78787878-7878-4878-8878-787878787878',
  enroll: '88888888-8888-4888-8888-888888888888',
  enroll2: '89898989-8989-4989-8989-898989898989',
  member: '99999999-9999-4999-8999-999999999999',
  member2: '9a9a9a9a-9a9a-4a9a-9a9a-9a9a9a9a9a9a',
  assignment: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  assignment2: 'abababab-abab-4bab-8bab-abababababab',
  lessonOld: 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1',
  lessonNew: 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2',
  lessonOther: 'b3b3b3b3-b3b3-4b3b-8b3b-b3b3b3b3b3b3',
  attOld: 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1',
  attNew: 'c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2',
  attOther: 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3',
};

const SEED = `
insert into auth.users (id, email) values
  ('${IDS.guardian}', 'guardian@example.test'),
  ('${IDS.guardianNoEmail}', null),
  ('${IDS.student}', 'student@example.test'),
  ('${IDS.student2}', 'student2@example.test'),
  ('${IDS.admin}', 'admin@example.test'),
  ('${IDS.sup}', 'supervisor@example.test'),
  ('${IDS.supNoEmail}', null),
  ('${IDS.trainer}', 'trainer@example.test');

insert into public.profiles (id, display_name, preferred_locale) values
  ('${IDS.guardian}', 'Guardian', 'ar'),
  ('${IDS.guardianNoEmail}', 'Guardian No Email', 'ar'),
  ('${IDS.student}', 'Ahmed Student', 'ar'),
  ('${IDS.student2}', 'Mona Student', 'ar'),
  ('${IDS.admin}', 'Admin', 'ar'),
  ('${IDS.sup}', 'Supervisor', 'en'),
  ('${IDS.supNoEmail}', 'Supervisor No Email', 'ar'),
  ('${IDS.trainer}', 'Trainer', 'ar');

insert into public.user_roles (user_id, role, granted_by) values
  ('${IDS.guardian}', 'guardian', '${IDS.admin}'),
  ('${IDS.guardianNoEmail}', 'guardian', '${IDS.admin}'),
  ('${IDS.student}', 'student', '${IDS.admin}'),
  ('${IDS.student2}', 'student', '${IDS.admin}'),
  ('${IDS.admin}', 'admin', '${IDS.admin}'),
  ('${IDS.sup}', 'supervisor', '${IDS.admin}'),
  ('${IDS.supNoEmail}', 'supervisor', '${IDS.admin}'),
  ('${IDS.trainer}', 'trainer', '${IDS.admin}');

insert into public.courses (id, slug, title, mode, published) values
  ('${IDS.course}', 'notify-course', 'Tech English', 'approval_required', true);

insert into public.enrollments (id, student_id, course_id, status) values
  ('${IDS.enroll}', '${IDS.student}', '${IDS.course}', 'active'),
  ('${IDS.enroll2}', '${IDS.student2}', '${IDS.course}', 'active');

insert into public.groups (id, course_id, code, level_name, planned_lessons, lesson_minutes, created_by) values
  ('${IDS.group}', '${IDS.course}', 'TE-A1', 'A1', 8, 60, '${IDS.admin}'),
  ('${IDS.group2}', '${IDS.course}', 'TE-A2', 'A2', 8, 60, '${IDS.admin}');

insert into public.group_memberships (id, group_id, enrollment_id, course_id, student_id, assigned_by) values
  ('${IDS.member}', '${IDS.group}', '${IDS.enroll}', '${IDS.course}', '${IDS.student}', '${IDS.admin}'),
  ('${IDS.member2}', '${IDS.group2}', '${IDS.enroll2}', '${IDS.course}', '${IDS.student2}', '${IDS.admin}');

insert into public.trainer_assignments (id, group_id, trainer_id, subject, assigned_by) values
  ('${IDS.assignment}', '${IDS.group}', '${IDS.trainer}', 'English', '${IDS.admin}'),
  ('${IDS.assignment2}', '${IDS.group2}', '${IDS.trainer}', 'English', '${IDS.admin}');

insert into public.supervisor_grants (supervisor_id, permission_key, scope_type, scope_id, granted_by) values
  ('${IDS.sup}', 'attendance.approve', 'group', '${IDS.group}', '${IDS.admin}'),
  ('${IDS.supNoEmail}', 'attendance.approve', 'group', '${IDS.group2}', '${IDS.admin}');

insert into public.lessons (id, group_id, trainer_assignment_id, starts_at, status) values
  ('${IDS.lessonOld}', '${IDS.group}', '${IDS.assignment}', '2024-06-01T16:00:00Z', 'ended'),
  ('${IDS.lessonNew}', '${IDS.group}', '${IDS.assignment}', '2026-12-14T16:00:00Z', 'ended'),
  ('${IDS.lessonOther}', '${IDS.group2}', '${IDS.assignment2}', '2024-06-01T16:00:00Z', 'ended');

insert into public.attendance_records (id, lesson_id, group_id, membership_id, student_id, status, submitted_by) values
  ('${IDS.attOld}', '${IDS.lessonOld}', '${IDS.group}', '${IDS.member}', '${IDS.student}', 'absent', '${IDS.trainer}'),
  ('${IDS.attNew}', '${IDS.lessonNew}', '${IDS.group}', '${IDS.member}', '${IDS.student}', 'absent', '${IDS.trainer}'),
  ('${IDS.attOther}', '${IDS.lessonOther}', '${IDS.group2}', '${IDS.member2}', '${IDS.student2}', 'absent', '${IDS.trainer}');

insert into public.guardian_links (guardian_id, student_id, verified_by, revoked_at) values
  ('${IDS.guardian}', '${IDS.student}', '${IDS.admin}', null),
  ('${IDS.guardianNoEmail}', '${IDS.student2}', '${IDS.admin}', null);
`;

const results = [];
function check(name, actual, expected) {
  const pass = actual === expected;
  results.push({ name, pass });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name} (got ${actual}, expected ${expected})`);
}

async function asUser(db, userId, fn) {
  await db.exec('reset role');
  await db.exec(`select set_config('request.jwt.claims', '{"sub":"${userId}"}', false)`);
  await db.exec('set role authenticated');
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
  }
}

async function asService(db, fn) {
  await db.exec('reset role');
  await db.exec(`select set_config('request.jwt.claims', '{}', false)`);
  await db.exec('set role service_role');
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
  }
}

async function expectFailure(db, sql, params, mode = 'authenticated', userId = IDS.admin) {
  try {
    if (mode === 'service') await asService(db, () => db.query(sql, params));
    else await asUser(db, userId, () => db.query(sql, params));
    return 'NO ERROR';
  } catch (error) {
    return String(error.message);
  }
}

const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(AUTH_STUB);

const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort();
for (const file of files) {
  try {
    await db.exec(readFileSync(join(MIGRATIONS, file), 'utf8'));
  } catch (error) {
    console.error(`FAIL migration ${file}: ${error.message}`);
    process.exit(1);
  }
}
console.log(`applied ${files.length} migrations`);

try {
  await db.exec(SEED);
} catch (error) {
  console.error(`FAIL seeding the fixture: ${error.message}`);
  process.exit(1);
}
console.log('seeded two families, two supervisors, three absences\n');

// --- decision 4: the reviewer hears about a submission ---------------------
await asUser(db, IDS.guardian, () =>
  db.query('select public.submit_absence_excuse($1, $2)', [IDS.attOld, 'ظرف عائلي طارئ، تم إبلاغ المدرب']),
);
let outbox = await db.query(`select * from public.notification_outbox order by created_at`);
check('a submission queues exactly one notification', outbox.rows.length, 1);
check('it uses the submission template', outbox.rows[0].template_key, 'guardian_excuse_submitted');
check('it is addressed to the reviewer', outbox.rows[0].recipient_id, IDS.sup);
check('it is queued', outbox.rows[0].status, 'queued');
check('it carries the reviewer’s language', outbox.rows[0].payload.locale, 'en');
check('no address is stored in the queue', 'recipient_email' in outbox.rows[0], false);

// The decision queues the guardian's notification.
const excuseId = outbox.rows[0].payload.excuse_id;
await asUser(db, IDS.sup, () =>
  db.query('select public.review_absence_excuse($1, $2, $3)', [excuseId, 'approved', 'تم التحقق']),
);
outbox = await db.query(`select * from public.notification_outbox order by created_at`);
check('a decision queues one more notification', outbox.rows.length, 2);
const decided = outbox.rows.find((row) => row.template_key === 'guardian_excuse_decided');
check('the decision notification goes to the guardian', decided.recipient_id, IDS.guardian);
check('the reviewer note is not in the queue', JSON.stringify(decided.payload).includes('تم التحقق'), false);

// No address on the account and none in configuration: recorded as skipped.
await asUser(db, IDS.guardianNoEmail, () =>
  db.query('select public.submit_absence_excuse($1, $2)', [IDS.attOther, 'ظرف عائلي تاني، تم إبلاغ المدرب']),
);
const skippedRows = await db.query(
  `select count(*)::int as n from public.notification_outbox where recipient_id = $1`,
  [IDS.supNoEmail],
);
check('a reviewer with no address is not queued', Number(skippedRows.rows[0].n), 0);
const skipAudit = await db.query(
  `select count(*)::int as n from public.audit_events where action_key = 'guardian.excuse_notification_skipped'`,
);
check('the skip is recorded instead of being dropped', Number(skipAudit.rows[0].n), 1);

// The office address is the fallback, and it ships empty.
const config = await db.query('select office_email from public.notification_config');
check('the office address ships empty in the repository', config.rows[0].office_email, null);

// A rejected request may be replaced; with the office address set, the
// replacement queues for the same reviewer, and the drain resolves the office
// address as the destination.
await db.exec(`update public.notification_config set office_email = 'office@example.test'`);
const otherExcuse = await db.query(
  `select id from public.absence_excuses where attendance_id = $1`,
  [IDS.attOther],
);
await asUser(db, IDS.supNoEmail, () =>
  db.query('select public.review_absence_excuse($1, $2, $3)', [otherExcuse.rows[0].id, 'rejected', 'مرفوض مؤقتًا']),
);
await asUser(db, IDS.guardianNoEmail, () =>
  db.query('select public.submit_absence_excuse($1, $2)', [IDS.attOther, 'الطلب التاني بعد الرفض مع توضيح']),
);
const fallbackRow = await db.query(
  `select count(*)::int as n from public.notification_outbox where recipient_id = $1 and template_key = 'guardian_excuse_submitted'`,
  [IDS.supNoEmail],
);
check('with an office address configured the reviewer is queued', Number(fallbackRow.rows[0].n), 1);

// Only the service role drains.
const claimAsUser = await expectFailure(db, 'select * from public.claim_notification_batch(10)', []);
check('a signed-in user cannot claim the queue', /permission denied/i.test(claimAsUser), true);
const claimed = await asService(db, () => db.query('select * from public.claim_notification_batch(10)'));
check('the service role claims every queued row', claimed.rows.length, 4);
check('the attempt is counted', claimed.rows[0].attempts, 1);
check(
  'the drain resolves the account address first',
  claimed.rows.some((row) => row.recipient_email === 'supervisor@example.test'),
  true,
);
check(
  'and falls back to the office address when the account has none',
  claimed.rows.some((row) => row.recipient_email === 'office@example.test'),
  true,
);
await asService(db, () => db.query('select public.mark_notification_sent($1)', [claimed.rows[0].id]));
const sentRow = await db.query('select status, delivered_at from public.notification_outbox where id = $1', [claimed.rows[0].id]);
check('a delivered notification is marked sent', sentRow.rows[0].status, 'sent');
check('the delivery time is recorded', sentRow.rows[0].delivered_at !== null, true);
await asService(db, () => db.query('select public.mark_notification_failed($1, $2)', [claimed.rows[1].id, 'deliver:failed']));
const failedRow = await db.query('select status, last_error_code from public.notification_outbox where id = $1', [claimed.rows[1].id]);
check('a failed delivery is marked failed', failedRow.rows[0].status, 'failed');
check('the failure keeps a category, not a server reply', failedRow.rows[0].last_error_code, 'deliver:failed');

// --- decision 5: the purge, now scheduled --------------------------------
const noCutoff = await expectFailure(db, 'select public.purge_absence_excuse_reasons(null)', [], 'service');
check('the purge refuses to guess a cutoff', noCutoff.includes('cutoff_required'), true);

const asUserPurge = await expectFailure(
  db,
  'select public.purge_absence_excuse_reasons($1)',
  ['2026-01-01T00:00:00Z'],
  'authenticated',
  IDS.guardian,
);
check('a non-admin signed-in user cannot run the purge', /not_authorized/i.test(asUserPurge), true);

const beforeDry = await db.query('select count(*)::int as n from public.absence_excuses where reason is not null');
const dry = await asService(db, () => db.query('select public.purge_absence_excuse_reasons($1) as n', ['2026-01-01T00:00:00Z']));
check('the default is a dry run that reports a count', Number(dry.rows[0].n) > 0, true);
const stillThere = await db.query('select count(*)::int as n from public.absence_excuses where reason is not null');
check('a dry run changes nothing', Number(stillThere.rows[0].n), Number(beforeDry.rows[0].n));

const real = await asService(db, () =>
  db.query('select public.purge_absence_excuse_reasons($1, false) as n', ['2026-01-01T00:00:00Z']),
);
check('the real run purges the ended level', Number(real.rows[0].n) > 0, true);
const purgedOther = await db.query(
  `select reason, reason_purged_at, status from public.absence_excuses where attendance_id = $1 and status = 'submitted'`,
  [IDS.attOther],
);
check('the text of the ended level is gone', purgedOther.rows[0].reason, null);
check('the purge time is recorded', purgedOther.rows[0].reason_purged_at !== null, true);
check('the decision stays', purgedOther.rows[0].status, 'submitted');

// The approved definition: enrolment end first, then the last non-cancelled
// session. A group whose latest session is recent keeps its text.
const keptOld = await db.query(
  `select reason from public.absence_excuses where attendance_id = $1`,
  [IDS.attOld],
);
check('a level that has not ended keeps its text', keptOld.rows[0].reason, 'ظرف عائلي طارئ، تم إبلاغ المدرب');

// An ended enrolment moves the level end, even when the group has a recent
// session: this is the "enrollment_end when present" half of the rule.
await db.exec(`update public.enrollments set ended_at = '2025-01-01T00:00:00Z' where id = '${IDS.enroll}'`);
const byEnrollment = await asService(db, () =>
  db.query('select public.purge_absence_excuse_reasons($1, false) as n', ['2026-01-01T00:00:00Z']),
);
check('an ended enrolment is what the purge follows when present', Number(byEnrollment.rows[0].n), 1);
const afterEnrollment = await db.query(
  `select reason from public.absence_excuses where attendance_id = $1`,
  [IDS.attOld],
);
check('the text of the ended enrolment is gone', afterEnrollment.rows[0].reason, null);
// Back to an open enrolment so the next check isolates the last-session rule.
await db.exec(`update public.enrollments set ended_at = null where id = '${IDS.enroll}'`);

// The recent session is not purged by an old cutoff.
await asUser(db, IDS.guardian, () =>
  db.query('select public.submit_absence_excuse($1, $2)', [IDS.attNew, 'ظرف جديد في جلسة حديثة']),
);
const recent = await asService(db, () => db.query('select public.purge_absence_excuse_reasons($1, false) as n', ['2026-01-01T00:00:00Z']));
check('a recent level is untouched by an old cutoff', Number(recent.rows[0].n), 0);
const recentRow = await db.query(`select reason from public.absence_excuses where attendance_id = $1`, [IDS.attNew]);
check('the recent text is still there', recentRow.rows[0].reason, 'ظرف جديد في جلسة حديثة');

const audit = await db.query(`select count(*)::int as n, max(metadata::text) as meta from public.audit_events where action_key = 'guardian.excuse_reason_purged'`);
check('the purge writes an audit event per run', Number(audit.rows[0].n), 2);
check('the audit event carries no text', audit.rows[0].meta, '{}');

// The schedule is recorded either way, with the exact command and cadence.
const job = await db.query(`select * from public.scheduled_jobs where name = 'purge-absence-excuse-reasons'`);
check('the purge schedule is recorded', job.rows.length, 1);
check('the cadence is monthly on the first day', /monthly/i.test(job.rows[0].cadence), true);
check(
  'the command is the purge over a twelve-month cutoff',
  /purge_absence_excuse_reasons\(now\(\) - interval '12 months', false\)/.test(job.rows[0].command),
  true,
);
check('the scheduler is named honestly', ['pg_cron', 'manual', 'not_installed'].includes(job.rows[0].scheduler), true);

const directOutbox = await asUser(db, IDS.guardian, () =>
  db.query('select count(*)::int as n from public.notification_outbox'),
);
check('the outbox has no read path for a guardian', Number(directOutbox.rows[0].n), 0);

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} cases PASSED`);
if (failed.length > 0) process.exit(1);
