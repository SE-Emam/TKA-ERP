// Local RLS test: the guardian attendance read (item 1a, 2026-12-21).
//
// Runs the repository's real migrations, in order, against an in-process
// PostgreSQL (PGlite, the same engine as the hosted database) with a stubbed
// auth.uid(), seeds synthetic rows only, and queries as the `authenticated`
// role so row level security applies.
//
// What it proves:
//   1. an active guardian reads exactly the linked student's sessions through
//      public.guardian_attendance(), with the lesson date, the session number,
//      the group code and the course title;
//   2. the function's projection carries no meeting link and no trainer free
//      text, and no student display name;
//   3. a guardian asking for a student they are not linked to is refused with
//      the same error as a student that does not exist;
//   4. a revoked link reads nothing, both when the link was already revoked and
//      when it is revoked while the account stays signed in;
//   5. a non-guardian (a student) cannot call the function at all;
//   6. the direct table paths stay closed: the guardian still reads zero rows
//      from attendance_records and zero from lessons, so this patch widens no
//      existing access. tests/rls/guardian-attendance-visibility.test.mjs keeps
//      asserting the same zero for the table read, and stays green.
//
// Run with: node tests/rls/guardian-attendance-read.test.mjs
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
  guardianActive: '11111111-1111-4111-8111-111111111111',
  guardianRevoked: '22222222-2222-4222-8222-222222222222',
  guardianUnlinked: '44444444-4444-4444-8444-444444444444',
  studentLinked: '33333333-3333-4333-8333-333333333333',
  studentOther: '55555555-5555-4555-8555-555555555555',
  trainer: '66666666-6666-4666-8666-666666666666',
  admin: '77777777-7777-4777-8777-777777777777',
  course: '88888888-8888-4888-8888-888888888888',
  courseOther: '99999999-9999-4999-8999-999999999999',
  group: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  groupOther: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  enrollment: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  enrollmentOther: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  membership: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
  membershipOther: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
  assignment: '12121212-1212-4212-8212-121212121212',
  assignmentOther: '13131313-1313-4313-8313-131313131313',
  lesson1: '14141414-1414-4414-8414-141414141414',
  lesson2: '15151515-1515-4515-8515-151515151515',
  lessonOther: '16161616-1616-4616-8616-161616161616',
  attendance1: '17171717-1717-4717-8717-171717171717',
  attendance2: '18181818-1818-4818-8818-181818181818',
  attendanceOther: '19191919-1919-4919-8919-191919191919',
};

// Two sessions for the linked student (the second one carries the trainer's
// excuse note) and one session for a student nobody here is linked to.
const SEED = `
insert into auth.users (id, email) values
  ('${IDS.guardianActive}', 'guardian.active@tka.test'),
  ('${IDS.guardianRevoked}', 'guardian.revoked@tka.test'),
  ('${IDS.guardianUnlinked}', 'guardian.unlinked@tka.test'),
  ('${IDS.studentLinked}', 'student.linked@tka.test'),
  ('${IDS.studentOther}', 'student.other@tka.test'),
  ('${IDS.trainer}', 'trainer@tka.test'),
  ('${IDS.admin}', 'admin@tka.test');

insert into public.profiles (id, display_name) values
  ('${IDS.guardianActive}', 'Active Guardian'),
  ('${IDS.guardianRevoked}', 'Revoked Guardian'),
  ('${IDS.guardianUnlinked}', 'Unlinked Guardian'),
  ('${IDS.studentLinked}', 'Linked Student'),
  ('${IDS.studentOther}', 'Other Student'),
  ('${IDS.trainer}', 'Trainer'),
  ('${IDS.admin}', 'Admin');

insert into public.user_roles (user_id, role, granted_by) values
  ('${IDS.guardianActive}', 'guardian', '${IDS.admin}'),
  ('${IDS.guardianRevoked}', 'guardian', '${IDS.admin}'),
  ('${IDS.guardianUnlinked}', 'guardian', '${IDS.admin}'),
  ('${IDS.studentLinked}', 'student', '${IDS.admin}'),
  ('${IDS.studentOther}', 'student', '${IDS.admin}'),
  ('${IDS.trainer}', 'trainer', '${IDS.admin}'),
  ('${IDS.admin}', 'admin', '${IDS.admin}');

insert into public.courses (id, slug, title, mode, published) values
  ('${IDS.course}', 'guardian-attendance-read', 'Tech English', 'approval_required', true),
  ('${IDS.courseOther}', 'guardian-attendance-read-other', 'Tech Makers', 'approval_required', true);

insert into public.enrollments (id, student_id, course_id, status) values
  ('${IDS.enrollment}', '${IDS.studentLinked}', '${IDS.course}', 'active'),
  ('${IDS.enrollmentOther}', '${IDS.studentOther}', '${IDS.courseOther}', 'active');

insert into public.groups (id, course_id, code, level_name, planned_lessons, lesson_minutes, created_by) values
  ('${IDS.group}', '${IDS.course}', 'TE-A1', 'A1', 8, 60, '${IDS.admin}'),
  ('${IDS.groupOther}', '${IDS.courseOther}', 'TM-A1', 'A1', 8, 90, '${IDS.admin}');

insert into public.group_memberships (id, group_id, enrollment_id, course_id, student_id, assigned_by) values
  ('${IDS.membership}', '${IDS.group}', '${IDS.enrollment}', '${IDS.course}', '${IDS.studentLinked}', '${IDS.admin}'),
  ('${IDS.membershipOther}', '${IDS.groupOther}', '${IDS.enrollmentOther}', '${IDS.courseOther}', '${IDS.studentOther}', '${IDS.admin}');

insert into public.trainer_assignments (id, group_id, trainer_id, subject, assigned_by) values
  ('${IDS.assignment}', '${IDS.group}', '${IDS.trainer}', 'English', '${IDS.admin}'),
  ('${IDS.assignmentOther}', '${IDS.groupOther}', '${IDS.trainer}', 'Scratch', '${IDS.admin}');

insert into public.lessons (id, group_id, trainer_assignment_id, starts_at, status) values
  ('${IDS.lesson1}', '${IDS.group}', '${IDS.assignment}', '2026-12-07T16:00:00Z', 'ended'),
  ('${IDS.lesson2}', '${IDS.group}', '${IDS.assignment}', '2026-12-14T16:00:00Z', 'ended'),
  ('${IDS.lessonOther}', '${IDS.groupOther}', '${IDS.assignmentOther}', '2026-12-14T14:00:00Z', 'ended');

insert into public.attendance_records
  (id, lesson_id, group_id, membership_id, student_id, status, excuse_reason, submitted_by) values
  ('${IDS.attendance1}', '${IDS.lesson1}', '${IDS.group}', '${IDS.membership}', '${IDS.studentLinked}', 'present', null, '${IDS.trainer}'),
  ('${IDS.attendance2}', '${IDS.lesson2}', '${IDS.group}', '${IDS.membership}', '${IDS.studentLinked}', 'absent', 'Trainer note: called ahead', '${IDS.trainer}'),
  ('${IDS.attendanceOther}', '${IDS.lessonOther}', '${IDS.groupOther}', '${IDS.membershipOther}', '${IDS.studentOther}', 'absent', null, '${IDS.trainer}');

insert into public.guardian_links (guardian_id, student_id, verified_by, revoked_at) values
  ('${IDS.guardianActive}', '${IDS.studentLinked}', '${IDS.admin}', null),
  ('${IDS.guardianRevoked}', '${IDS.studentLinked}', '${IDS.admin}', '2026-12-20T10:00:00Z');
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

async function callAttendance(db, userId, studentId) {
  return asUser(db, userId, () =>
    db.query(`select * from public.guardian_attendance('${studentId}')`),
  );
}

async function expectFailure(db, userId, sql) {
  try {
    await asUser(db, userId, () => db.query(sql));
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
console.log('seeded two linked students, three lessons, three attendance rows\n');

// 1. The linked student's own sessions, and only those.
const linked = await callAttendance(db, IDS.guardianActive, IDS.studentLinked);
check('the active guardian reads the two sessions of the linked student', linked.rows.length, 2);
check(
  'every row belongs to the linked student',
  linked.rows.every((row) => row.student_id === IDS.studentLinked),
  true,
);
check(
  'newest session first, numbered 2 then 1',
  linked.rows.map((row) => row.session_number).join(','),
  '2,1',
);
check('the course title travels with the row', linked.rows[0].course_title, 'Tech English');
check('the group code travels with the row', linked.rows[0].group_code, 'TE-A1');
check('the level travels with the row', linked.rows[0].level_name, 'A1');
check('the attendance status is the recorded one', linked.rows[0].attendance_status, 'absent');
check(
  'the trainer note surfaces only as a boolean',
  String(linked.rows.map((row) => row.has_excuse_on_file).join(',')),
  'true,false',
);
check('no excuse text is returned', 'excuse_reason' in linked.rows[0], false);
check('no meeting link is returned', 'meeting_url' in linked.rows[0], false);

// 2. The projection itself: the function declares no such columns.
const declared = await db.query(`
  select parameter_name
    from information_schema.parameters
   where specific_name like 'guardian_attendance%'
   order by ordinal_position`);
const columns = declared.rows.map((row) => row.parameter_name);
check('the function declares no excuse_reason column', columns.includes('excuse_reason'), false);
check('the function declares no meeting_url column', columns.includes('meeting_url'), false);
check('the function declares no display name column', columns.some((c) => /name$/.test(c) && c !== 'level_name'), false);

// 3. A guardian who is not linked to that student is refused, and the refusal
//    does not say whether the student exists.
const notLinked = await expectFailure(
  db,
  IDS.guardianUnlinked,
  `select * from public.guardian_attendance('${IDS.studentLinked}')`,
);
check('an unlinked guardian is refused', notLinked.includes('not_linked'), true);
const missing = await expectFailure(
  db,
  IDS.guardianUnlinked,
  `select * from public.guardian_attendance('00000000-0000-4000-8000-000000000000')`,
);
check('a student id that does not exist gives the same refusal', missing.includes('not_linked'), true);
const otherStudent = await expectFailure(
  db,
  IDS.guardianActive,
  `select * from public.guardian_attendance('${IDS.studentOther}')`,
);
check('the active guardian cannot read another family’s student', otherStudent.includes('not_linked'), true);

// 4. A revoked link reads nothing - already revoked...
const revoked = await expectFailure(
  db,
  IDS.guardianRevoked,
  `select * from public.guardian_attendance('${IDS.studentLinked}')`,
);
check('a guardian whose link was revoked is refused', revoked.includes('not_linked'), true);

// ...and revoked while the account stays signed in.
const beforeRevoke = await callAttendance(db, IDS.guardianActive, IDS.studentLinked);
check('the link is still active before revocation', beforeRevoke.rows.length, 2);
await db.exec(`update public.guardian_links set revoked_at = now() where guardian_id = '${IDS.guardianActive}'`);
const afterRevoke = await expectFailure(
  db,
  IDS.guardianActive,
  `select * from public.guardian_attendance('${IDS.studentLinked}')`,
);
check('revoking the link stops the read at once', afterRevoke.includes('not_linked'), true);
await db.exec(`update public.guardian_links set revoked_at = null where guardian_id = '${IDS.guardianActive}'`);

// 5. The guardian role itself is required.
const studentCall = await expectFailure(
  db,
  IDS.studentLinked,
  `select * from public.guardian_attendance('${IDS.studentLinked}')`,
);
check('a student cannot call the guardian read', studentCall.includes('not_authorized'), true);

// 6. No widening: the direct table paths stay closed to the guardian.
const directAttendance = await asUser(db, IDS.guardianActive, () =>
  db.query('select count(*)::int as n from public.attendance_records'),
);
check('the guardian still reads zero rows from attendance_records', Number(directAttendance.rows[0].n), 0);
const directLessons = await asUser(db, IDS.guardianActive, () =>
  db.query('select count(*)::int as n from public.lessons'),
);
check('the guardian still reads zero rows from lessons', Number(directLessons.rows[0].n), 0);
// Decision 9 (2026-12-22) opened exactly one profile row to a guardian: the
// actively linked student's. Before it, this read was 1 (own row only).
const directProfiles = await asUser(db, IDS.guardianActive, () =>
  db.query('select count(*)::int as n from public.profiles'),
);
// Wave 5 (20261254000000) dropped the row policy that opened a student's
// profile to a guardian: the name now comes from guardian_linked_student_names().
check('the guardian reads only their own profile row', Number(directProfiles.rows[0].n), 1);
const nameRpc = await asUser(db, IDS.guardianActive, () =>
  db.query('select * from public.guardian_linked_student_names()'),
);
check('the name function answers with the linked student', nameRpc.rows.length, 1);

// 7. Execute grants: authenticated only.
const grants = await db.query(`
  select
    has_function_privilege('authenticated', 'public.guardian_attendance(uuid)', 'execute') as authenticated_can,
    has_function_privilege('anon', 'public.guardian_attendance(uuid)', 'execute') as anon_can`);
check('authenticated may execute the read', grants.rows[0].authenticated_can, true);
check('anon may not execute the read', grants.rows[0].anon_can, false);

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} cases PASSED`);
if (failed.length > 0) process.exit(1);
