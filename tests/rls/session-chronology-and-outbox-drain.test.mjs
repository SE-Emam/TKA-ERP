// Local RLS test: chronological session numbers, and the outbox drain.
//
// Runs the repository's real migrations against an in-process PostgreSQL
// (PGlite), seeds synthetic rows only, and queries as the `authenticated` role.
//
// What it proves:
//   decision 12 (wave 5) - a back-dated insert and a date edit both renumber the
//     group chronologically, a cancelled session keeps its number and its
//     cancelled status, a session with no date has no number, and the unique
//     index never sees a duplicate on the way;
//   decision 4 (wave 5)  - the drain claims a row once, marks sent or failed,
//     stops at the attempt cap, reaps a dead claim, refuses a non-administrator,
//     and the registered jobs say plainly whether they are running.
//
// Run with: node tests/rls/session-chronology-and-outbox-drain.test.mjs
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
  admin: '33333333-3333-4333-8333-333333333333',
  trainer: '44444444-4444-4444-8444-444444444444',
  guardian: '11111111-1111-4111-8111-111111111111',
  student: '22222222-2222-4222-8222-222222222222',
  course: '55555555-5555-4555-8555-555555555555',
  groupA: '66666666-6666-4666-8666-666666666666',
  groupB: '67676767-6767-4767-8767-676767676767',
  enroll: '77777777-7777-4777-8777-777777777777',
  member: '88888888-8888-4888-8888-888888888888',
  assignmentA: '99999999-9999-4999-8999-999999999999',
  assignmentB: '9a9a9a9a-9a9a-4a9a-9a9a-9a9a9a9a9a9a',
  lessonSep: 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1',
  lessonNov: 'a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2',
  lessonJun: 'a3a3a3a3-a3a3-4a3a-8a3a-a3a3a3a3a3a3',
  lessonDec: 'a4a4a4a4-a4a4-4a4a-8a4a-a4a4a4a4a4a4',
  lessonNoDate: 'a5a5a5a5-a5a5-4a5a-8a5a-a5a5a5a5a5a5',
  lessonB: 'a6a6a6a6-a6a6-4a6a-8a6a-a6a6a6a6a6a6',
  outbox1: 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1',
  outbox2: 'c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2',
  outbox3: 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3',
  outbox4: 'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c4c4',
  outbox5: 'c5c5c5c5-c5c5-4c5c-8c5c-c5c5c5c5c5c5',
};

const SEED = `
insert into auth.users (id, email) values
  ('${IDS.admin}', 'admin@tka.test'),
  ('${IDS.trainer}', 'trainer@tka.test'),
  ('${IDS.guardian}', 'guardian@tka.test'),
  ('${IDS.student}', 'student@tka.test');

insert into public.profiles (id, display_name) values
  ('${IDS.admin}', 'Admin'),
  ('${IDS.trainer}', 'Trainer'),
  ('${IDS.guardian}', 'Guardian'),
  ('${IDS.student}', 'Student');

insert into public.user_roles (user_id, role, granted_by) values
  ('${IDS.admin}', 'admin', '${IDS.admin}'),
  ('${IDS.trainer}', 'trainer', '${IDS.admin}'),
  ('${IDS.guardian}', 'guardian', '${IDS.admin}'),
  ('${IDS.student}', 'student', '${IDS.admin}');

insert into public.courses (id, slug, title, mode, published) values
  ('${IDS.course}', 'chronology', 'Tech English', 'approval_required', true);

insert into public.enrollments (id, student_id, course_id, status) values
  ('${IDS.enroll}', '${IDS.student}', '${IDS.course}', 'active');

insert into public.groups (id, course_id, code, level_name, planned_lessons, lesson_minutes, created_by) values
  ('${IDS.groupA}', '${IDS.course}', 'TE-C1', 'A1', 8, 60, '${IDS.admin}'),
  ('${IDS.groupB}', '${IDS.course}', 'TE-C2', 'A2', 8, 60, '${IDS.admin}');

insert into public.group_memberships (group_id, enrollment_id, course_id, student_id, assigned_by) values
  ('${IDS.groupA}', '${IDS.enroll}', '${IDS.course}', '${IDS.student}', '${IDS.admin}');

insert into public.trainer_assignments (id, group_id, trainer_id, subject, assigned_by) values
  ('${IDS.assignmentA}', '${IDS.groupA}', '${IDS.trainer}', 'English', '${IDS.admin}'),
  ('${IDS.assignmentB}', '${IDS.groupB}', '${IDS.trainer}', 'English', '${IDS.admin}');

-- Two sessions, in date order, so the append rule numbers them 1 and 2.
insert into public.lessons (id, group_id, trainer_assignment_id, starts_at, status) values
  ('${IDS.lessonSep}', '${IDS.groupA}', '${IDS.assignmentA}', '2026-09-01T16:00:00Z', 'ended'),
  ('${IDS.lessonNov}', '${IDS.groupA}', '${IDS.assignmentA}', '2026-11-01T16:00:00Z', 'ended'),
  ('${IDS.lessonB}',  '${IDS.groupB}', '${IDS.assignmentB}', '2026-10-01T16:00:00Z', 'ended');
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

async function expectFailure(db, userId, sql, params) {
  try {
    await asUser(db, userId, () => db.query(sql, params));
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

const numbers = async () =>
  (
    await db.query(
      `select id, session_number, status from public.lessons where group_id = '${IDS.groupA}' order by session_number nulls last`,
    )
  ).rows;

console.log('\n--- decision 12: chronological, on every write ---');
const seeded = await numbers();
check('two dated sessions are numbered 1 and 2', seeded.map((r) => r.session_number).join(','), '1,2');

// A back-dated insert: it must take the first position, not the third.
await db.exec(`insert into public.lessons (id, group_id, trainer_assignment_id, starts_at, status) values
  ('${IDS.lessonJun}', '${IDS.groupA}', '${IDS.assignmentA}', '2026-06-01T16:00:00Z', 'ended')`);
const afterBackdated = await numbers();
check('a back-dated insert takes the earliest number', afterBackdated[0].id, IDS.lessonJun);
check('and the group is renumbered 1,2,3', afterBackdated.map((r) => r.session_number).join(','), '1,2,3');
check('the newest session is now 3', afterBackdated[2].id, IDS.lessonNov);

// Editing a date moves the session, and the numbers follow.
await db.exec(`update public.lessons set starts_at = '2027-01-01T16:00:00Z' where id = '${IDS.lessonSep}'`);
const afterEdit = await numbers();
check('a date edit renumbers the group', afterEdit.map((r) => r.session_number).join(','), '1,2,3');
check('the edited session is last', afterEdit[2].id, IDS.lessonSep);

// Cancelling keeps the number and the status, and the others stay put.
await db.exec(`update public.lessons set status = 'cancelled' where id = '${IDS.lessonNov}'`);
const afterCancel = await numbers();
const cancelled = afterCancel.find((r) => r.id === IDS.lessonNov);
check('a cancelled session keeps its number', cancelled.session_number, 2);
check('and still reads as cancelled', cancelled.status, 'cancelled');

// A new session lands in the free slot after the reserved one.
await db.exec(`insert into public.lessons (id, group_id, trainer_assignment_id, starts_at, status) values
  ('${IDS.lessonDec}', '${IDS.groupA}', '${IDS.assignmentA}', '2026-12-15T16:00:00Z', 'ended')`);
const afterSlot = await numbers();
check('the new session takes the free slot 3', afterSlot.find((r) => r.id === IDS.lessonDec).session_number, 3);
check('the cancelled session still holds 2', afterSlot.find((r) => r.id === IDS.lessonNov).session_number, 2);
check('the last session moves to 4', afterSlot.find((r) => r.id === IDS.lessonSep).session_number, 4);
check(
  'no two sessions share a number',
  new Set(afterSlot.map((r) => r.session_number)).size,
  afterSlot.length,
);

// A session with no date has no number, and takes none from the others.
await db.exec(`insert into public.lessons (id, group_id, trainer_assignment_id, starts_at, status) values
  ('${IDS.lessonNoDate}', '${IDS.groupA}', '${IDS.assignmentA}', null, 'scheduled')`);
const noDate = (await db.query(`select session_number from public.lessons where id = '${IDS.lessonNoDate}'`)).rows[0];
check('a session with no date has no number', noDate.session_number, null);

// Another group is untouched.
const groupB = (await db.query(`select session_number from public.lessons where group_id = '${IDS.groupB}'`)).rows;
check('the other group keeps its own numbering', groupB.map((r) => r.session_number).join(','), '1');

console.log('\n--- decision 4: the drain ---');
await db.exec(`insert into public.notification_outbox (id, recipient_id, template_key, channel, payload, idempotency_key) values
  ('${IDS.outbox1}', '${IDS.trainer}', 'absence_excuse_submitted', 'email',
   '{"subject":"عذر جديد","body":"تم تقديم عذر."}', 'k1'),
  ('${IDS.outbox2}', '${IDS.trainer}', 'absence_excuse_submitted', 'email',
   '{"subject":"عذر جديد","body":"تم تقديم عذر."}', 'k2'),
  ('${IDS.outbox3}', '${IDS.trainer}', 'absence_excuse_submitted', 'email',
   '{"subject":"x","body":"y"}', 'k3'),
  ('${IDS.outbox4}', '${IDS.trainer}', 'absence_excuse_submitted', 'email',
   '{"subject":"x","body":"y"}', 'k4'),
  ('${IDS.outbox5}', '${IDS.trainer}', 'absence_excuse_submitted', 'whatsapp',
   '{"subject":"x","body":"y"}', 'k5')`);

const claimed = await asUser(db, IDS.admin, () => db.query('select * from public.notification_outbox_claim(2)'));
check('a claim hands out the batch size asked for', claimed.rows.length, 2);
check('a claimed row is processing', claimed.rows[0].status, 'processing');
check('and its attempt is counted', Number(claimed.rows[0].attempts), 1);
check('and it is locked', claimed.rows[0].locked_at !== null, true);

const again = await asUser(db, IDS.admin, () => db.query('select * from public.notification_outbox_claim(2)'));
check('a claimed row is not handed out twice', again.rows.some((r) => r.id === claimed.rows[0].id), false);

const marked = await asUser(db, IDS.admin, () =>
  db.query('select public.notification_outbox_mark($1, true, null) as outcome', [claimed.rows[0].id]),
);
check('a good send is recorded as sent', marked.rows[0].outcome, 'sent');
const sentRow = (await db.query(`select status, delivered_at from public.notification_outbox where id = '${claimed.rows[0].id}'`)).rows[0];
check('the row says sent', sentRow.status, 'sent');
check('with a delivery time', sentRow.delivered_at !== null, true);

const retried = await asUser(db, IDS.admin, () =>
  db.query('select public.notification_outbox_mark($1, false, $2) as outcome', [claimed.rows[1].id, 'recipient_rejected']),
);
check('a failed send goes back to the queue', retried.rows[0].outcome, 'queued');
const queuedRow = (await db.query(`select status, next_attempt_at, last_error_code from public.notification_outbox where id = '${claimed.rows[1].id}'`)).rows[0];
check('with a backoff', queuedRow.next_attempt_at !== null, true);
check('and the error code kept', queuedRow.last_error_code, 'recipient_rejected');

// The cap: a row at five attempts is never claimed again.
await db.exec(`update public.notification_outbox set attempts = 5, status = 'queued', next_attempt_at = null where id = '${IDS.outbox3}'`);
const capClaim = await asUser(db, IDS.admin, () => db.query('select * from public.notification_outbox_claim(10)'));
check('a row at the attempt cap is not claimed', capClaim.rows.some((r) => r.id === IDS.outbox3), false);
const capped = await asUser(db, IDS.admin, () =>
  db.query('select public.notification_outbox_mark($1, false, null) as outcome', [IDS.outbox3]),
);
check('a failure at the cap is final', capped.rows[0].outcome, 'failed');
const cappedRow = (await db.query(`select status, last_error_code from public.notification_outbox where id = '${IDS.outbox3}'`)).rows[0];
check('and names the cap', cappedRow.last_error_code, 'attempt_cap_reached');

// A dead claim is reaped, not stranded.
await db.exec(`update public.notification_outbox
   set status = 'processing', attempts = 2, locked_at = now() - interval '20 minutes'
 where id = '${IDS.outbox4}'`);
const reaped = await asUser(db, IDS.admin, () => db.query('select public.notification_outbox_reap() as n'));
check('the reap moves the stale claim', Number(reaped.rows[0].n) >= 1, true);
const reapedRow = (await db.query(`select status, locked_at from public.notification_outbox where id = '${IDS.outbox4}'`)).rows[0];
check('a reaped row is queued again', reapedRow.status, 'queued');
check('and its lock is cleared', reapedRow.locked_at, null);

// A non-administrator cannot drive the queue.
const notAdmin = await expectFailure(db, IDS.guardian, 'select * from public.notification_outbox_claim(1)');
check('a guardian cannot claim notifications', /not_authorized/.test(notAdmin), true);
const notAdminMark = await expectFailure(db, IDS.guardian, 'select public.notification_outbox_mark($1, true, null)', [IDS.outbox4]);
check('a guardian cannot mark a notification sent', /not_authorized/.test(notAdminMark), true);
const anon = await db.query("select has_function_privilege('anon', 'public.notification_outbox_claim(integer)', 'execute') as ok");
check('anon cannot execute the claim', anon.rows[0].ok, false);

console.log('\n--- the schedule is named honestly ---');
const jobs = (
  await db.query("select name, scheduler, note from public.scheduled_jobs where name in ('purge-absence-excuse-reasons','reap-notification-outbox','drain-notification-outbox') order by name")
).rows;
check('all three jobs are registered', jobs.length, 3);
check(
  'a job that is not scheduled does not claim to be',
  jobs.filter((j) => j.name !== 'drain-notification-outbox').every((j) => ['pg_cron', 'not_installed'].includes(j.scheduler)),
  true,
);
check('the drain job is external, and says so', jobs.find((j) => j.name === 'drain-notification-outbox').scheduler, 'external');
check(
  'the not-scheduled note names the extension step',
  jobs.some((j) => /pg_cron/.test(j.note) && /register_scheduled_jobs/.test(j.note)),
  true,
);

// Registration is a service-role action: the SQL editor, a migration, or an
// operator. Run it the way the hosted step will.
await db.exec("select set_config('request.jwt.claims', '{}', false)");
let register = 'NO ERROR';
try {
  await db.query('select public.register_scheduled_jobs()');
} catch (error) {
  register = `${error.message} ${error.detail ?? ''}`;
}
check('registering without pg_cron fails loudly', /pg_cron_not_installed/.test(register), true);
check('and names the exact step', /Dashboard -> Database -> Extensions -> pg_cron/.test(register), true);
const registerAsGuardian = await expectFailure(db, IDS.guardian, 'select public.register_scheduled_jobs()');
check('a guardian cannot register jobs', /not_authorized|permission denied/i.test(registerAsGuardian), true);

const passed = results.filter((r) => r.pass).length;
console.log(`\n${passed}/${results.length} cases PASSED`);
process.exit(passed === results.length ? 0 : 1);
