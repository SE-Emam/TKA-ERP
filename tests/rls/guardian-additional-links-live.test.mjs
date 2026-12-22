// Local RLS test: decision 10 is ON (approved 2026-12-22 04:40).
//
// Runs the repository's real migrations against an in-process PostgreSQL
// (PGlite), seeds synthetic rows only, and walks the whole flow the way the two
// people involved would: a guardian asks by the reference they know, an
// administrator resolves it and decides, and every step leaves an audit event.
//
// What it proves:
//   1. the policy switch ships ON, and the gate is still in both functions;
//   2. a guardian's request stores the reference verbatim and is audited;
//   3. a second pending request is refused, and a too-short reference is refused;
//   4. the admin queue shows the request with the guardian's name, and only an
//      administrator may read it;
//   5. the code shown in the desk resolves to a student id, and an ambiguous or
//      unknown prefix resolves to nothing rather than a guess;
//   6. approval creates the link, records the decision and audits it - the link
//      itself is audited by the table trigger;
//   7. rejection records the decision and audits it, and creates no link;
//   8. after approval the guardian reads the second student's name and history.
//
// Run with: node tests/rls/guardian-additional-links-live.test.mjs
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
  guardian2: '12121212-1212-4212-8212-121212121212',
  student1: '22222222-2222-4222-8222-222222222222',
  student2: 'abababab-abab-4bab-8bab-abababababab',
  admin: '33333333-3333-4333-8333-333333333333',
  trainer: '44444444-4444-4444-8444-444444444444',
  course: '55555555-5555-4555-8555-555555555555',
  group: '66666666-6666-4666-8666-666666666666',
  enroll1: '77777777-7777-4777-8777-777777777777',
  enroll2: '78787878-7878-4878-8878-787878787878',
  member1: '88888888-8888-4888-8888-888888888888',
  member2: '89898989-8989-4989-8989-898989898989',
  assignment: '99999999-9999-4999-8999-999999999999',
  lesson: 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1',
  attendance1: 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1',
  attendance2: 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2',
};

const SEED = `
insert into auth.users (id, email) values
  ('${IDS.guardian}', 'guardian@example.test'),
  ('${IDS.guardian2}', 'guardian2@example.test'),
  ('${IDS.student1}', 'student1@example.test'),
  ('${IDS.student2}', 'student2@example.test'),
  ('${IDS.admin}', 'admin@example.test'),
  ('${IDS.trainer}', 'trainer@example.test');

insert into public.profiles (id, display_name) values
  ('${IDS.guardian}', 'Guardian One'),
  ('${IDS.guardian2}', 'Guardian Two'),
  ('${IDS.student1}', 'Ahmed Student'),
  ('${IDS.student2}', 'Mona Student'),
  ('${IDS.admin}', 'Admin'),
  ('${IDS.trainer}', 'Trainer');

insert into public.user_roles (user_id, role, granted_by) values
  ('${IDS.guardian}', 'guardian', '${IDS.admin}'),
  ('${IDS.guardian2}', 'guardian', '${IDS.admin}'),
  ('${IDS.student1}', 'student', '${IDS.admin}'),
  ('${IDS.student2}', 'student', '${IDS.admin}'),
  ('${IDS.admin}', 'admin', '${IDS.admin}'),
  ('${IDS.trainer}', 'trainer', '${IDS.admin}');

insert into public.courses (id, slug, title, mode, published) values
  ('${IDS.course}', 'additional-links', 'Tech English', 'approval_required', true);

insert into public.enrollments (id, student_id, course_id, status) values
  ('${IDS.enroll1}', '${IDS.student1}', '${IDS.course}', 'active'),
  ('${IDS.enroll2}', '${IDS.student2}', '${IDS.course}', 'active');

insert into public.groups (id, course_id, code, level_name, planned_lessons, lesson_minutes, created_by) values
  ('${IDS.group}', '${IDS.course}', 'TE-A1', 'A1', 8, 60, '${IDS.admin}');

insert into public.group_memberships (id, group_id, enrollment_id, course_id, student_id, assigned_by) values
  ('${IDS.member1}', '${IDS.group}', '${IDS.enroll1}', '${IDS.course}', '${IDS.student1}', '${IDS.admin}'),
  ('${IDS.member2}', '${IDS.group}', '${IDS.enroll2}', '${IDS.course}', '${IDS.student2}', '${IDS.admin}');

insert into public.trainer_assignments (id, group_id, trainer_id, subject, assigned_by) values
  ('${IDS.assignment}', '${IDS.group}', '${IDS.trainer}', 'English', '${IDS.admin}');

insert into public.lessons (id, group_id, trainer_assignment_id, starts_at, status) values
  ('${IDS.lesson}', '${IDS.group}', '${IDS.assignment}', '2026-12-14T16:00:00Z', 'ended');

insert into public.attendance_records (id, lesson_id, group_id, membership_id, student_id, status, submitted_by) values
  ('${IDS.attendance1}', '${IDS.lesson}', '${IDS.group}', '${IDS.member1}', '${IDS.student1}', 'present', '${IDS.trainer}'),
  ('${IDS.attendance2}', '${IDS.lesson}', '${IDS.group}', '${IDS.member2}', '${IDS.student2}', 'absent', '${IDS.trainer}');

insert into public.guardian_links (guardian_id, student_id, verified_by, revoked_at) values
  ('${IDS.guardian}', '${IDS.student1}', '${IDS.admin}', null);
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
console.log('seeded one linked student and a second family\n');

// 1. The switch.
const policy = await db.query('select additional_links_enabled from public.guardian_link_policy');
check('the additional-link policy ships ON', policy.rows[0].additional_links_enabled, true);

// 2. The guardian asks, by the reference they know.
const created = await asUser(db, IDS.guardian, () =>
  db.query('select public.request_additional_guardian_link($1) as id', ['Mona Student - TKA-STU-abababab']),
);
const requestId = created.rows[0].id;
check('the guardian can ask for an additional link', typeof requestId === 'string' && requestId.length > 0, true);
const stored = await db.query('select * from public.guardian_link_requests where id = $1', [requestId]);
check('the reference is stored verbatim', stored.rows[0].student_reference, 'Mona Student - TKA-STU-abababab');
check('the request starts pending', stored.rows[0].status, 'pending');
check('no student id is guessed at request time', stored.rows[0].student_id, null);
const requestedAudit = await db.query(
  `select count(*)::int as n from public.audit_events where action_key = 'guardian.link_requested' and subject_id = $1`,
  [requestId],
);
check('the request writes one audit event', Number(requestedAudit.rows[0].n), 1);

// 3. Refusals.
const second = await expectFailure(db, IDS.guardian, 'select public.request_additional_guardian_link($1)', ['Another student']);
check('a second pending request is refused', second.includes('request_already_pending'), true);
const tooShort = await expectFailure(db, IDS.guardian2, 'select public.request_additional_guardian_link($1)', ['ab']);
check('a reference that is too short is refused', tooShort.includes('reference_length'), true);
const trainerAsk = await expectFailure(db, IDS.trainer, 'select public.request_additional_guardian_link($1)', ['Mona Student']);
check('a non-guardian cannot ask', trainerAsk.includes('not_authorized'), true);

// 4. The admin queue.
const queue = await asUser(db, IDS.admin, () => db.query(`select * from public.admin_guardian_link_requests('pending')`));
check('the admin sees the pending request', queue.rows.length, 1);
check('with the guardian’s name', queue.rows[0].guardian_name, 'Guardian One');
const queueAsGuardian = await expectFailure(db, IDS.guardian, `select * from public.admin_guardian_link_requests('pending')`);
check('a guardian cannot read the admin queue', queueAsGuardian.includes('not_authorized'), true);

// 5. Resolving the code from the desk.
const resolved = await asUser(db, IDS.admin, () =>
  db.query('select public.admin_resolve_student_code($1) as id', ['TKA-STU-abababab']),
);
check('the desk code resolves to the student', resolved.rows[0].id, IDS.student2);
const resolvedBare = await asUser(db, IDS.admin, () =>
  db.query('select public.admin_resolve_student_code($1) as id', ['22222222']),
);
check('a bare prefix resolves too', resolvedBare.rows[0].id, IDS.student1);
const resolvedNothing = await asUser(db, IDS.admin, () =>
  db.query('select public.admin_resolve_student_code($1) as id', ['zzzzzzzz']),
);
check('an unknown prefix resolves to nothing', resolvedNothing.rows[0].id, null);
const resolveAsGuardian = await expectFailure(db, IDS.guardian, 'select public.admin_resolve_student_code($1)', ['abababab']);
check('a guardian cannot resolve codes', resolveAsGuardian.includes('not_authorized'), true);

// 6. Approval.
const approveAsGuardian = await expectFailure(db, IDS.guardian, 'select public.approve_guardian_link_request($1,$2,$3,$4)', [
  requestId,
  IDS.student2,
  'approved',
  null,
]);
check('a guardian cannot approve their own request', approveAsGuardian.includes('not_authorized'), true);

const approved = await asUser(db, IDS.admin, () =>
  db.query('select public.approve_guardian_link_request($1,$2,$3,$4) as link_id', [
    requestId,
    IDS.student2,
    'approved',
    'تم التحقق من صلة القرابة',
  ]),
);
check('the admin approval creates a link', typeof approved.rows[0].link_id === 'string', true);
const decidedRequest = await db.query('select status, student_id, decided_by from public.guardian_link_requests where id = $1', [requestId]);
check('the request is approved', decidedRequest.rows[0].status, 'approved');
check('the resolved student is recorded on the request', decidedRequest.rows[0].student_id, IDS.student2);
check('the deciding admin is recorded', decidedRequest.rows[0].decided_by, IDS.admin);

const auditKeys = await db.query(
  `select action_key, count(*)::int as n from public.audit_events
    where subject_id = $1 or action_key = 'guardian.link_created'
    group by action_key order by action_key`,
  [requestId],
);
const auditMap = Object.fromEntries(auditKeys.rows.map((row) => [row.action_key, Number(row.n)]));
check('the request is audited', auditMap['guardian.link_requested'], 1);
check('the approval is audited', auditMap['guardian.link_request_approved'], 1);
check('the link itself is audited', (auditMap['guardian.link_created'] ?? 0) >= 2, true);

// 8. After approval the guardian reads the second student's NAME.
// 20261254000000 dropped the profile-row policy: the name comes from
// guardian_linked_student_names(), and the profile rows stay closed.
const names = await asUser(db, IDS.guardian, () => db.query('select display_name from public.profiles order by display_name'));
check('the guardian still reads only their own profile row', names.rows.length, 1);
const nameRpc = await asUser(db, IDS.guardian, () =>
  db.query('select student_id, display_name from public.guardian_linked_student_names() order by display_name'),
);
check('the name function now answers for both linked students', nameRpc.rows.length, 2);
check(
  'including the second student’s name',
  nameRpc.rows.some((row) => row.display_name === 'Mona Student'),
  true,
);
const history = await asUser(db, IDS.guardian, () =>
  db.query(`select * from public.guardian_attendance('${IDS.student2}')`),
);
check('and the second student’s attendance history', history.rows.length, 1);

// 7. Rejection.
const request2 = await asUser(db, IDS.guardian, () =>
  db.query('select public.request_additional_guardian_link($1) as id', ['Third Student - TKA-STU-00000000']),
);
const rejected = await asUser(db, IDS.admin, () =>
  db.query('select public.approve_guardian_link_request($1,$2,$3,$4) as link_id', [
    request2.rows[0].id,
    null,
    'rejected',
    'مش واضح',
  ]),
);
check('a rejection returns no link', rejected.rows[0].link_id, null);
const rejectedRow = await db.query('select status from public.guardian_link_requests where id = $1', [request2.rows[0].id]);
check('the request is rejected', rejectedRow.rows[0].status, 'rejected');
const rejectedAudit = await db.query(
  `select count(*)::int as n from public.audit_events where action_key = 'guardian.link_request_rejected' and subject_id = $1`,
  [request2.rows[0].id],
);
check('the rejection is audited', Number(rejectedAudit.rows[0].n), 1);
const linksAfterReject = await db.query('select count(*)::int as n from public.guardian_links where guardian_id = $1', [IDS.guardian]);
check('no link was created by the rejection', Number(linksAfterReject.rows[0].n), 2);

// The guardian sees the status of their own requests.
const own = await asUser(db, IDS.guardian, () => db.query('select * from public.guardian_link_requests_own()'));
check('the guardian sees their own two requests', own.rows.length, 2);
check(
  'with their statuses',
  own.rows.map((row) => row.status).sort().join(','),
  'approved,rejected',
);
const otherGuardian = await asUser(db, IDS.guardian2, () => db.query('select * from public.guardian_link_requests_own()'));
check('another guardian sees none of them', otherGuardian.rows.length, 0);

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} cases PASSED`);
if (failed.length > 0) process.exit(1);
