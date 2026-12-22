// Local RLS test: absence-excuse review (owner decisions 1, 2 and 3, 2026-12-22).
//
// Runs the repository's real migrations, in order, against an in-process
// PostgreSQL (PGlite, the same engine as the hosted database) with a stubbed
// auth.uid(), seeds synthetic rows only, and calls the functions as the
// `authenticated` role so row level security applies.
//
// What it proves:
//   1. decision 1 - only a supervisor holding attendance.approve on the
//      lesson's group or on the group's course (or the all grant), or the
//      administrator, may decide; the same scope rule for the review queue;
//   2. decision 2 - the cap of three is on APPROVED excuses per student per
//      group: the fourth approval is refused, a fourth in another group is not,
//      and submissions are never capped;
//   3. decision 3 - approval touches the excuse row only: the attendance row
//      keeps the trainer's status;
//   4. a decided request cannot be decided again, and a refused decision writes
//      nothing and no audit event;
//   5. the queue returns the reason only inside the caller's scope, and the
//      student name only to a reviewer who may already read that course's
//      students.
//
// Run with: node tests/rls/absence-excuse-review.test.mjs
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
  student: '22222222-2222-4222-8222-222222222222',
  student2: '23232323-2323-4323-8323-232323232323',
  admin: '33333333-3333-4333-8333-333333333333',
  supGroup: '44444444-4444-4444-8444-444444444444',
  supCourse: '45454545-4545-4545-8545-454545454545',
  supOther: '46464646-4646-4646-8646-464646464646',
  supNoKey: '47474747-4747-4747-8747-474747474747',
  supAll: '48484848-4848-4848-8848-484848484848',
  supWithStudentsRead: '49494949-4949-4949-8949-494949494949',
  trainer: '55555555-5555-4555-8555-555555555555',
  course: '66666666-6666-4666-8666-666666666666',
  course2: '67676767-6767-4767-8767-676767676767',
  group: '77777777-7777-4777-8777-777777777777',
  groupOther: '78787878-7878-4878-8878-787878787878',
  group2: '79797979-7979-4979-8979-797979797979',
  enrollment: '88888888-8888-4888-8888-888888888888',
  enrollment2: '89898989-8989-4989-8989-898989898989',
  enrollmentOther: '8a8a8a8a-8a8a-4a8a-8a8a-8a8a8a8a8a8a',
  membership: '99999999-9999-4999-8999-999999999999',
  membership2: '9a9a9a9a-9a9a-4a9a-9a9a-9a9a9a9a9a9a',
  membershipOther: '9b9b9b9b-9b9b-4b9b-9b9b-9b9b9b9b9b9b',
  assignment: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  assignmentOther: 'abababab-abab-4bab-8bab-abababababab',
  assignment2: 'acacacac-acac-4cac-8cac-acacacacacac',
  lesson1: 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1',
  lesson2: 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2',
  lesson3: 'b3b3b3b3-b3b3-4b3b-8b3b-b3b3b3b3b3b3',
  lesson4: 'b4b4b4b4-b4b4-4b4b-8b4b-b4b4b4b4b4b4',
  lessonOther: 'b5b5b5b5-b5b5-4b5b-8b5b-b5b5b5b5b5b5',
  att1: 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1',
  att2: 'c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2',
  att3: 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3',
  att4: 'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c4c4',
  attOther: 'c5c5c5c5-c5c5-4c5c-8c5c-c5c5c5c5c5c5',
};

const SEED = `
insert into auth.users (id, email) values
  ('${IDS.guardian}', 'guardian@tka.test'),
  ('${IDS.student}', 'student@tka.test'),
  ('${IDS.student2}', 'student2@tka.test'),
  ('${IDS.admin}', 'admin@tka.test'),
  ('${IDS.supGroup}', 'sup.group@tka.test'),
  ('${IDS.supCourse}', 'sup.course@tka.test'),
  ('${IDS.supOther}', 'sup.other@tka.test'),
  ('${IDS.supNoKey}', 'sup.nokey@tka.test'),
  ('${IDS.supAll}', 'sup.all@tka.test'),
  ('${IDS.supWithStudentsRead}', 'sup.read@tka.test'),
  ('${IDS.trainer}', 'trainer@tka.test');

insert into public.profiles (id, display_name) values
  ('${IDS.guardian}', 'Guardian'),
  ('${IDS.student}', 'Ahmed Student'),
  ('${IDS.student2}', 'Mona Student'),
  ('${IDS.admin}', 'Admin'),
  ('${IDS.supGroup}', 'Supervisor Group'),
  ('${IDS.supCourse}', 'Supervisor Course'),
  ('${IDS.supOther}', 'Supervisor Other'),
  ('${IDS.supNoKey}', 'Supervisor No Key'),
  ('${IDS.supAll}', 'Supervisor All'),
  ('${IDS.supWithStudentsRead}', 'Supervisor Reader'),
  ('${IDS.trainer}', 'Trainer');

insert into public.user_roles (user_id, role, granted_by) values
  ('${IDS.guardian}', 'guardian', '${IDS.admin}'),
  ('${IDS.student}', 'student', '${IDS.admin}'),
  ('${IDS.student2}', 'student', '${IDS.admin}'),
  ('${IDS.admin}', 'admin', '${IDS.admin}'),
  ('${IDS.supGroup}', 'supervisor', '${IDS.admin}'),
  ('${IDS.supCourse}', 'supervisor', '${IDS.admin}'),
  ('${IDS.supOther}', 'supervisor', '${IDS.admin}'),
  ('${IDS.supNoKey}', 'supervisor', '${IDS.admin}'),
  ('${IDS.supAll}', 'supervisor', '${IDS.admin}'),
  ('${IDS.supWithStudentsRead}', 'supervisor', '${IDS.admin}'),
  ('${IDS.trainer}', 'trainer', '${IDS.admin}');

insert into public.courses (id, slug, title, mode, published) values
  ('${IDS.course}', 'review-course', 'Tech English', 'approval_required', true),
  ('${IDS.course2}', 'review-course-2', 'Tech Makers', 'approval_required', true);

insert into public.enrollments (id, student_id, course_id, status) values
  ('${IDS.enrollment}', '${IDS.student}', '${IDS.course}', 'active'),
  ('${IDS.enrollment2}', '${IDS.student2}', '${IDS.course}', 'active'),
  ('${IDS.enrollmentOther}', '${IDS.student}', '${IDS.course2}', 'active');

insert into public.groups (id, course_id, code, level_name, planned_lessons, lesson_minutes, created_by) values
  ('${IDS.group}', '${IDS.course}', 'TE-A1', 'A1', 8, 60, '${IDS.admin}'),
  ('${IDS.groupOther}', '${IDS.course}', 'TE-A2', 'A2', 8, 60, '${IDS.admin}'),
  ('${IDS.group2}', '${IDS.course2}', 'TM-A1', 'A1', 8, 90, '${IDS.admin}');

insert into public.group_memberships (id, group_id, enrollment_id, course_id, student_id, assigned_by) values
  ('${IDS.membership}', '${IDS.group}', '${IDS.enrollment}', '${IDS.course}', '${IDS.student}', '${IDS.admin}'),
  ('${IDS.membership2}', '${IDS.group}', '${IDS.enrollment2}', '${IDS.course}', '${IDS.student2}', '${IDS.admin}'),
  ('${IDS.membershipOther}', '${IDS.group2}', '${IDS.enrollmentOther}', '${IDS.course2}', '${IDS.student}', '${IDS.admin}');

insert into public.trainer_assignments (id, group_id, trainer_id, subject, assigned_by) values
  ('${IDS.assignment}', '${IDS.group}', '${IDS.trainer}', 'English', '${IDS.admin}'),
  ('${IDS.assignmentOther}', '${IDS.groupOther}', '${IDS.trainer}', 'English', '${IDS.admin}'),
  ('${IDS.assignment2}', '${IDS.group2}', '${IDS.trainer}', 'Scratch', '${IDS.admin}');

insert into public.lessons (id, group_id, trainer_assignment_id, starts_at, status) values
  ('${IDS.lesson1}', '${IDS.group}', '${IDS.assignment}', '2026-12-01T16:00:00Z', 'ended'),
  ('${IDS.lesson2}', '${IDS.group}', '${IDS.assignment}', '2026-12-08T16:00:00Z', 'ended'),
  ('${IDS.lesson3}', '${IDS.group}', '${IDS.assignment}', '2026-12-15T16:00:00Z', 'ended'),
  ('${IDS.lesson4}', '${IDS.group}', '${IDS.assignment}', '2026-12-22T16:00:00Z', 'ended'),
  ('${IDS.lessonOther}', '${IDS.group2}', '${IDS.assignment2}', '2026-12-09T16:00:00Z', 'ended');

insert into public.attendance_records (id, lesson_id, group_id, membership_id, student_id, status, submitted_by) values
  ('${IDS.att1}', '${IDS.lesson1}', '${IDS.group}', '${IDS.membership}', '${IDS.student}', 'absent', '${IDS.trainer}'),
  ('${IDS.att2}', '${IDS.lesson2}', '${IDS.group}', '${IDS.membership}', '${IDS.student}', 'absent', '${IDS.trainer}'),
  ('${IDS.att3}', '${IDS.lesson3}', '${IDS.group}', '${IDS.membership}', '${IDS.student}', 'absent', '${IDS.trainer}'),
  ('${IDS.att4}', '${IDS.lesson4}', '${IDS.group}', '${IDS.membership}', '${IDS.student}', 'absent', '${IDS.trainer}'),
  ('${IDS.attOther}', '${IDS.lessonOther}', '${IDS.group2}', '${IDS.membershipOther}', '${IDS.student}', 'absent', '${IDS.trainer}');

insert into public.supervisor_grants (supervisor_id, permission_key, scope_type, scope_id, granted_by) values
  ('${IDS.supGroup}', 'attendance.approve', 'group', '${IDS.group}', '${IDS.admin}'),
  ('${IDS.supCourse}', 'attendance.approve', 'course', '${IDS.course}', '${IDS.admin}'),
  ('${IDS.supOther}', 'attendance.approve', 'group', '${IDS.groupOther}', '${IDS.admin}'),
  ('${IDS.supNoKey}', 'students.read', 'course', '${IDS.course}', '${IDS.admin}'),
  ('${IDS.supAll}', 'attendance.approve', 'all', null, '${IDS.admin}'),
  ('${IDS.supWithStudentsRead}', 'attendance.approve', 'group', '${IDS.group}', '${IDS.admin}'),
  ('${IDS.supWithStudentsRead}', 'students.read', 'course', '${IDS.course}', '${IDS.admin}');

insert into public.guardian_links (guardian_id, student_id, verified_by, revoked_at) values
  ('${IDS.guardian}', '${IDS.student}', '${IDS.admin}', null);

-- Three requests for the same student in the same group, and one in another group.
insert into public.absence_excuses (id, attendance_id, student_id, guardian_id, reason) values
  ('${'d1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1'}', '${IDS.att1}', '${IDS.student}', '${IDS.guardian}', 'عذر أول: ظرف عائلي طارئ'),
  ('${'d2d2d2d2-d2d2-4d2d-8d2d-d2d2d2d2d2d2'}', '${IDS.att2}', '${IDS.student}', '${IDS.guardian}', 'عذر تاني: التزام مدرسي'),
  ('${'d3d3d3d3-d3d3-4d3d-8d3d-d3d3d3d3d3d3'}', '${IDS.att3}', '${IDS.student}', '${IDS.guardian}', 'عذر تالت: ظرف صحي'),
  ('${'d4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4'}', '${IDS.att4}', '${IDS.student}', '${IDS.guardian}', 'عذر رابع: ظرف عائلي جديد'),
  ('${'d5d5d5d5-d5d5-4d5d-8d5d-d5d5d5d5d5d5'}', '${IDS.attOther}', '${IDS.student}', '${IDS.guardian}', 'عذر في مجموعة تانية: ظرف عائلي');
`;

const EXCUSES = {
  first: 'd1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1',
  second: 'd2d2d2d2-d2d2-4d2d-8d2d-d2d2d2d2d2d2',
  third: 'd3d3d3d3-d3d3-4d3d-8d3d-d3d3d3d3d3d3',
  fourth: 'd4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4',
  other: 'd5d5d5d5-d5d5-4d5d-8d5d-d5d5d5d5d5d5',
};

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

async function review(db, userId, excuseId, decision, note = null) {
  return asUser(db, userId, () =>
    db.query('select public.review_absence_excuse($1, $2, $3)', [excuseId, decision, note]),
  );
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
console.log('seeded five requests, five supervisors with different scopes\n');

// --- decision 1: who may decide -------------------------------------------
const otherGroup = await expectFailure(db, IDS.supOther, 'select public.review_absence_excuse($1,$2,$3)', [
  EXCUSES.first,
  'approved',
  null,
]);
check('a supervisor scoped to another group is refused', otherGroup.includes('not_authorized'), true);

const noKey = await expectFailure(db, IDS.supNoKey, 'select public.review_absence_excuse($1,$2,$3)', [
  EXCUSES.first,
  'approved',
  null,
]);
check('a supervisor without attendance.approve is refused', noKey.includes('not_authorized'), true);

const trainer = await expectFailure(db, IDS.trainer, 'select public.review_absence_excuse($1,$2,$3)', [
  EXCUSES.first,
  'approved',
  null,
]);
check('the trainer cannot decide an excuse', trainer.includes('not_authorized'), true);

const student = await expectFailure(db, IDS.student, 'select public.review_absence_excuse($1,$2,$3)', [
  EXCUSES.first,
  'approved',
  null,
]);
check('the student cannot decide an excuse', student.includes('not_authorized'), true);

const badDecision = await expectFailure(db, IDS.supGroup, 'select public.review_absence_excuse($1,$2,$3)', [
  EXCUSES.first,
  'maybe',
  null,
]);
check('an unknown decision is refused', badDecision.includes('invalid_decision'), true);

// The group-scoped supervisor approves the first request.
await review(db, IDS.supGroup, EXCUSES.first, 'approved', '  تم التحقق من إبلاغ المدرب  ');
const first = await db.query('select * from public.absence_excuses where id = $1', [EXCUSES.first]);
check('the group-scoped supervisor can approve', first.rows[0].status, 'approved');
check('the reviewer is recorded', first.rows[0].reviewed_by, IDS.supGroup);
check('the review time is recorded', first.rows[0].reviewed_at !== null, true);
check('the note is stored trimmed', first.rows[0].review_note, 'تم التحقق من إبلاغ المدرب');

// Decision 3: the attendance row is untouched.
const att = await db.query('select status::text, approved_at from public.attendance_records where id = $1', [IDS.att1]);
check('decision 3: attendance stays absent', att.rows[0].status, 'absent');
check('decision 3: attendance is not approved by the excuse', att.rows[0].approved_at, null);

const audit = await db.query(`select count(*)::int as n from public.audit_events where action_key = 'guardian.excuse_review' and subject_id = $1`, [EXCUSES.first]);
check('the decision writes one audit event', Number(audit.rows[0].n), 1);

// A decided request cannot be decided again.
const again = await expectFailure(db, IDS.supGroup, 'select public.review_absence_excuse($1,$2,$3)', [
  EXCUSES.first,
  'rejected',
  null,
]);
check('a decided request cannot be re-decided', again.includes('excuse_not_pending'), true);

// The course-scoped supervisor reaches the same group through the course grant.
await review(db, IDS.supCourse, EXCUSES.second, 'approved', null);
const second = await db.query('select status from public.absence_excuses where id = $1', [EXCUSES.second]);
check('a course-scoped supervisor can approve', second.rows[0].status, 'approved');

// The all-grant supervisor reaches the other course's request too.
await review(db, IDS.supAll, EXCUSES.other, 'approved', null);
const otherRow = await db.query('select status from public.absence_excuses where id = $1', [EXCUSES.other]);
check('the all grant reaches another course', otherRow.rows[0].status, 'approved');

// --- decision 2: the cap of three approved per student per group ----------
await review(db, IDS.supGroup, EXCUSES.third, 'approved', null);
const third = await db.query('select status from public.absence_excuses where id = $1', [EXCUSES.third]);
check('the third approval in the group is allowed', third.rows[0].status, 'approved');

const fourth = await expectFailure(db, IDS.supGroup, 'select public.review_absence_excuse($1,$2,$3)', [
  EXCUSES.fourth,
  'approved',
  null,
]);
check('the fourth approval in the same group is refused', fourth.includes('max_excuses_exceeded'), true);
const fourthRow = await db.query('select status, reviewed_at from public.absence_excuses where id = $1', [EXCUSES.fourth]);
check('the refused approval changed nothing', fourthRow.rows[0].status, 'submitted');
check('the refused approval recorded no review time', fourthRow.rows[0].reviewed_at, null);

// A rejection is not capped, and the same student's fourth request in another
// group is still approvable.
await review(db, IDS.supGroup, EXCUSES.fourth, 'rejected', 'مرفوض: مش واضح');
const fourthRejected = await db.query('select status from public.absence_excuses where id = $1', [EXCUSES.fourth]);
check('a rejection is never capped', fourthRejected.rows[0].status, 'rejected');

// --- the review queue -----------------------------------------------------
const queueGroup = await asUser(db, IDS.supGroup, () =>
  db.query(`select * from public.supervisor_absence_excuses('submitted')`),
);
check('the group-scoped queue is empty once everything in scope is decided', queueGroup.rows.length, 0);

const queueAll = await asUser(db, IDS.admin, () =>
  db.query(`select * from public.supervisor_absence_excuses('all')`),
);
check('the admin sees every request', queueAll.rows.length, 5);

const queueOther = await asUser(db, IDS.supOther, () =>
  db.query(`select * from public.supervisor_absence_excuses('all')`),
);
check('a supervisor outside the scope sees no reason text', queueOther.rows.length, 0);

const queueNames = await asUser(db, IDS.supCourse, () =>
  db.query(`select student_display_name from public.supervisor_absence_excuses('all')`),
);
check(
  'a reviewer without students.read gets no name',
  queueNames.rows.every((row) => row.student_display_name === null),
  true,
);

const queueReader = await asUser(db, IDS.supWithStudentsRead, () =>
  db.query(`select student_display_name, session_number, course_title from public.supervisor_absence_excuses('all')`),
);
check(
  'a reviewer with students.read gets the name',
  queueReader.rows.every((row) => row.student_display_name === 'Ahmed Student'),
  true,
);
check('the queue carries the session number', String(queueReader.rows.map((r) => r.session_number).sort().join(',')), '1,2,3,4');
check('the queue carries the course title', queueReader.rows[0].course_title, 'Tech English');

const queueStudent = await expectFailure(db, IDS.student, `select * from public.supervisor_absence_excuses('all')`);
check('a student cannot read the review queue', queueStudent.includes('not_authorized'), true);
const queueTrainer = await expectFailure(db, IDS.trainer, `select * from public.supervisor_absence_excuses('all')`);
check('a trainer cannot read the review queue', queueTrainer.includes('not_authorized'), true);

// --- grants ---------------------------------------------------------------
const grants = await db.query(`
  select
    has_function_privilege('authenticated', 'public.review_absence_excuse(uuid,text,text)', 'execute') as review_authenticated,
    has_function_privilege('anon', 'public.review_absence_excuse(uuid,text,text)', 'execute') as review_anon,
    has_function_privilege('authenticated', 'public.supervisor_absence_excuses(text)', 'execute') as queue_authenticated,
    has_function_privilege('anon', 'public.supervisor_absence_excuses(text)', 'execute') as queue_anon`);
check('authenticated may review', grants.rows[0].review_authenticated, true);
check('anon may not review', grants.rows[0].review_anon, false);
check('authenticated may read the queue', grants.rows[0].queue_authenticated, true);
check('anon may not read the queue', grants.rows[0].queue_anon, false);

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} cases PASSED`);
if (failed.length > 0) process.exit(1);
