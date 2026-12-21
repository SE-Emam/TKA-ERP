// Local RLS test: a supervisor's students view must stay inside the grant.
//
// Defect: a group-scoped `students.view` grant returns no student at all. The
// students tab reads `list_supervisor_enrollments()` (security definer) and,
// for direct reads, the `enrollments` policy; both accept only all/course
// scope, so a group-scoped grant matches nothing and the page shows a
// restricted notice next to an empty state.
//
// This scaffold runs the repository's real migrations, in order, against an
// in-process PostgreSQL (PGlite), seeds synthetic fixtures only, and queries as
// the `authenticated` role so row level security applies.
//
// The invariants below hold whichever policy the owner picks (group column on
// enrollments, course-scoped grant, or join through membership): with a
// group-scoped students.view grant, the supervisor never sees a student outside
// their group, in the same course or in another one.
//
// The positive expectation (the supervisor sees their own group's student) is
// policy-dependent and is selected with TKA_SUPERVISOR_STUDENTS_OPTION:
//   base (default) -> the defect: the supervisor sees nothing, RPC refused
//   1              -> enrollments.group_id carries the group
//   2              -> a group-scoped row is refused, one clear message
//   3              -> resolved through group_memberships
//
// Run with: node tests/rls/supervisor-students-scope.test.mjs
// No network, no hosted project, no live data.
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const MIGRATIONS = join(ROOT, 'supabase/migrations');
const OPTION = process.env.TKA_SUPERVISOR_STUDENTS_OPTION ?? 'base';
if (!['base', '1', '2', '3'].includes(OPTION)) {
  console.error(`Unknown TKA_SUPERVISOR_STUDENTS_OPTION: ${OPTION} (use base, 1, 2 or 3)`);
  process.exit(2);
}

// Supabase provides the auth schema, the roles and auth.uid(); a bare
// PostgreSQL does not. This stub is the only piece the test adds.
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
  admin: '11111111-1111-4111-8111-000000000001',
  supervisor: '11111111-1111-4111-8111-000000000002',
  studentInGroup: '11111111-1111-4111-8111-000000000003',
  studentOtherGroup: '11111111-1111-4111-8111-000000000004',
  studentUnplaced: '11111111-1111-4111-8111-000000000005',
  studentOtherCourse: '11111111-1111-4111-8111-000000000006',
  supervisorCourse: '11111111-1111-4111-8111-000000000007',
  supervisorGroupsOnly: '11111111-1111-4111-8111-000000000008',
  supervisorGranted: '11111111-1111-4111-8111-000000000009',
  program: '22222222-2222-4222-8222-000000000001',
  courseTechEnglish: '33333333-3333-4333-8333-000000000001',
  courseOther: '33333333-3333-4333-8333-000000000002',
  groupScoped: '44444444-4444-4444-8444-000000000001',
  groupSameCourse: '44444444-4444-4444-8444-000000000002',
  groupOtherCourse: '44444444-4444-4444-8444-000000000003',
  enrollmentInGroup: '55555555-5555-4555-8555-000000000001',
  enrollmentOtherGroup: '55555555-5555-4555-8555-000000000002',
  enrollmentUnplaced: '55555555-5555-4555-8555-000000000003',
  enrollmentOtherCourse: '55555555-5555-4555-8555-000000000004',
  membershipInGroup: '66666666-6666-4666-8666-000000000001',
  membershipOtherGroup: '66666666-6666-4666-8666-000000000002',
  membershipOtherCourse: '66666666-6666-4666-8666-000000000003',
  grantStudentsGroup: '77777777-7777-4777-8777-000000000001',
  grantGroupsView: '77777777-7777-4777-8777-000000000002',
};

// Synthetic fixture: one Tech English-style course with two groups and one
// unplaced student, one other course, and a supervisor limited to one group.
const FIXTURE = `
insert into auth.users (id) values
  ('${IDS.admin}'), ('${IDS.supervisor}'), ('${IDS.studentInGroup}'),
  ('${IDS.studentOtherGroup}'), ('${IDS.studentUnplaced}'), ('${IDS.studentOtherCourse}'),
  ('${IDS.supervisorCourse}'), ('${IDS.supervisorGroupsOnly}'), ('${IDS.supervisorGranted}');

insert into public.profiles (id, display_name) values
  ('${IDS.admin}', 'Synthetic Admin'),
  ('${IDS.supervisor}', 'Synthetic Supervisor'),
  ('${IDS.studentInGroup}', 'Synthetic Student In Group'),
  ('${IDS.studentOtherGroup}', 'Synthetic Student Other Group'),
  ('${IDS.studentUnplaced}', 'Synthetic Student Unplaced'),
  ('${IDS.studentOtherCourse}', 'Synthetic Student Other Course'),
  ('${IDS.supervisorCourse}', 'Synthetic Course Supervisor'),
  ('${IDS.supervisorGroupsOnly}', 'Synthetic Groups-Only Supervisor'),
  ('${IDS.supervisorGranted}', 'Synthetic Newly Granted Supervisor');

insert into public.user_roles (user_id, role, granted_by) values
  ('${IDS.admin}', 'admin', '${IDS.admin}'),
  ('${IDS.supervisor}', 'supervisor', '${IDS.admin}'),
  ('${IDS.studentInGroup}', 'student', '${IDS.admin}'),
  ('${IDS.studentOtherGroup}', 'student', '${IDS.admin}'),
  ('${IDS.studentUnplaced}', 'student', '${IDS.admin}'),
  ('${IDS.studentOtherCourse}', 'student', '${IDS.admin}'),
  ('${IDS.supervisorCourse}', 'supervisor', '${IDS.admin}'),
  ('${IDS.supervisorGroupsOnly}', 'supervisor', '${IDS.admin}'),
  ('${IDS.supervisorGranted}', 'supervisor', '${IDS.admin}');

insert into public.programs (id, slug, title, published)
  values ('${IDS.program}', 'synthetic-program', 'Synthetic Program', true);

insert into public.courses (id, program_id, slug, title, mode, published, min_age, max_age) values
  ('${IDS.courseTechEnglish}', '${IDS.program}', 'synthetic-tech-english', 'Synthetic Tech English', 'approval_required', true, 8, 18),
  ('${IDS.courseOther}', '${IDS.program}', 'synthetic-other-course', 'Synthetic Other Course', 'approval_required', true, 8, 18);

insert into public.groups (id, course_id, code, level_name, planned_lessons, lesson_minutes, status, created_by) values
  ('${IDS.groupScoped}', '${IDS.courseTechEnglish}', 'PREVIEW-21DEC', 'A1', 12, 60, 'open', '${IDS.admin}'),
  ('${IDS.groupSameCourse}', '${IDS.courseTechEnglish}', 'SYNTH-G2', 'A1', 12, 60, 'open', '${IDS.admin}'),
  ('${IDS.groupOtherCourse}', '${IDS.courseOther}', 'SYNTH-G3', 'B1', 12, 60, 'open', '${IDS.admin}');

insert into public.enrollments (id, student_id, course_id, status, started_at) values
  ('${IDS.enrollmentInGroup}', '${IDS.studentInGroup}', '${IDS.courseTechEnglish}', 'active', now()),
  ('${IDS.enrollmentOtherGroup}', '${IDS.studentOtherGroup}', '${IDS.courseTechEnglish}', 'active', now()),
  ('${IDS.enrollmentUnplaced}', '${IDS.studentUnplaced}', '${IDS.courseTechEnglish}', 'active', now()),
  ('${IDS.enrollmentOtherCourse}', '${IDS.studentOtherCourse}', '${IDS.courseOther}', 'active', now());

insert into public.group_memberships (id, group_id, enrollment_id, course_id, student_id, assigned_by) values
  ('${IDS.membershipInGroup}', '${IDS.groupScoped}', '${IDS.enrollmentInGroup}', '${IDS.courseTechEnglish}', '${IDS.studentInGroup}', '${IDS.admin}'),
  ('${IDS.membershipOtherGroup}', '${IDS.groupSameCourse}', '${IDS.enrollmentOtherGroup}', '${IDS.courseTechEnglish}', '${IDS.studentOtherGroup}', '${IDS.admin}'),
  ('${IDS.membershipOtherCourse}', '${IDS.groupOtherCourse}', '${IDS.enrollmentOtherCourse}', '${IDS.courseOther}', '${IDS.studentOtherCourse}', '${IDS.admin}');

-- The live shape under test: a group-scoped students.view row plus the
-- groups.view row that already works. Inserted directly because the admin RPC
-- refuses group scope for students.view at this commit.
insert into public.supervisor_grants (id, supervisor_id, permission_key, scope_type, scope_id, granted_by) values
  ('${IDS.grantStudentsGroup}', '${IDS.supervisor}', 'students.view', 'group', '${IDS.groupScoped}', '${IDS.admin}'),
  ('${IDS.grantGroupsView}', '${IDS.supervisor}', 'groups.view', 'group', '${IDS.groupScoped}', '${IDS.admin}');

-- Controls: a course-scoped students.view row (the approved shape) and a
-- supervisor with groups.view only. The newly granted supervisor starts empty
-- and is granted through the admin RPC further down.
insert into public.supervisor_grants (supervisor_id, permission_key, scope_type, scope_id, granted_by) values
  ('${IDS.supervisorCourse}', 'students.view', 'course', '${IDS.courseTechEnglish}', '${IDS.admin}'),
  ('${IDS.supervisorGroupsOnly}', 'groups.view', 'group', '${IDS.groupScoped}', '${IDS.admin}');
`;

const results = [];
function check(name, actual, expected) {
  const pass = JSON.stringify(actual) === JSON.stringify(expected);
  results.push({ name, pass, actual, expected });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name} (got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)})`);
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

async function countAs(db, userId, sql) {
  const { rows } = await asUser(db, userId, () => db.query(sql));
  return Number(rows[0].n);
}

async function idsAs(db, userId, sql) {
  const { rows } = await asUser(db, userId, () => db.query(sql));
  return rows.map((row) => row.id).sort();
}

async function rpcAs(db, userId) {
  try {
    const { rows } = await asUser(db, userId, () => db.query('select enrollment_id as id from public.list_supervisor_enrollments()'));
    return { ok: true, ids: rows.map((row) => row.id).sort(), message: null };
  } catch (error) {
    return { ok: false, ids: [], message: error.message };
  }
}

async function grantAsAdmin(db, supervisorId, key, scopeType, scopeId) {
  return asUser(db, IDS.admin, async () => {
    try {
      const { rows } = await db.query(
        'select public.admin_grant_supervisor_permission($1::uuid, $2::text, $3::text, $4::uuid) as id',
        [supervisorId, key, scopeType, scopeId],
      );
      return { ok: true, id: rows[0]?.id ?? null, message: null };
    } catch (error) {
      return { ok: false, id: null, message: error.message };
    }
  });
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
  await db.exec(FIXTURE);
} catch (error) {
  console.error(`FAIL seeding the synthetic fixture: ${error.message}`);
  process.exit(1);
}
console.log(`seeded the synthetic fixture (policy option: ${OPTION})\n`);

const allEnrollments = [
  IDS.enrollmentInGroup,
  IDS.enrollmentOtherGroup,
  IDS.enrollmentOtherCourse,
  IDS.enrollmentUnplaced,
].sort();

// --- Control: the admin still sees every enrollment in both courses. --------
check('admin reads all four synthetic enrollments',
  await idsAs(db, IDS.admin, 'select id from public.enrollments'), allEnrollments);
check('admin RPC returns all four synthetic enrollments',
  (await rpcAs(db, IDS.admin)).ids, allEnrollments);

// --- Invariants that hold under every policy option. ------------------------
// The supervisor's grant covers one group in the Tech English course. Whatever
// the option, nothing outside that group may reach them.
check('supervisor cannot read the student in another group of the same course',
  await countAs(db, IDS.supervisor,
    `select count(*)::int as n from public.enrollments where id = '${IDS.enrollmentOtherGroup}'`), 0);
check('supervisor cannot read the unplaced student in the same course',
  await countAs(db, IDS.supervisor,
    `select count(*)::int as n from public.enrollments where id = '${IDS.enrollmentUnplaced}'`), 0);
check('supervisor cannot read any enrollment in another course',
  await countAs(db, IDS.supervisor,
    `select count(*)::int as n from public.enrollments where course_id = '${IDS.courseOther}'`), 0);
check('supervisor cannot read another course group',
  await countAs(db, IDS.supervisor,
    `select count(*)::int as n from public.groups where id = '${IDS.groupOtherCourse}'`), 0);
check('supervisor cannot read another course membership',
  await countAs(db, IDS.supervisor,
    `select count(*)::int as n from public.group_memberships where id = '${IDS.membershipOtherCourse}'`), 0);
check('supervisor reads only their own grants',
  await countAs(db, IDS.supervisor, 'select count(*)::int as n from public.supervisor_grants'), 2);
check('supervisor reads the group their grant covers',
  await countAs(db, IDS.supervisor,
    `select count(*)::int as n from public.groups where id = '${IDS.groupScoped}'`), 1);

// --- Controls that must hold in every mode. --------------------------------
check('course-scoped supervisor reads every enrollment in that course',
  await idsAs(db, IDS.supervisorCourse, 'select id from public.enrollments'),
  [IDS.enrollmentInGroup, IDS.enrollmentOtherGroup, IDS.enrollmentUnplaced].sort());
check('course-scoped supervisor reads nothing from another course',
  await countAs(db, IDS.supervisorCourse,
    `select count(*)::int as n from public.enrollments where course_id = '${IDS.courseOther}'`), 0);
check('groups.view alone opens no enrollment',
  await countAs(db, IDS.supervisorGroupsOnly, 'select count(*)::int as n from public.enrollments'), 0);
check('groups.view alone is refused by the enrollment RPC',
  (await rpcAs(db, IDS.supervisorGroupsOnly)).ok, false);
check('an ungranted supervisor reads no enrollment',
  await countAs(db, IDS.supervisorGranted, 'select count(*)::int as n from public.enrollments'), 0);

// --- Grant allowlist: no grant may be created that silently matches nothing.
const missingGroup = await grantAsAdmin(db, IDS.supervisorGranted, 'students.view', 'group',
  '99999999-9999-4999-8999-0000000000ff');
if (OPTION === 'base' || OPTION === '2') {
  check('group scope is refused for students.view', missingGroup.ok, false);
  check('the refusal names the scope, not a missing group',
    String(missingGroup.message).includes('invalid_scope_for_key'), true);
} else {
  const created = await grantAsAdmin(db, IDS.supervisorGranted, 'students.view', 'group', IDS.groupScoped);
  check('admin can grant students.view on a real group', created.ok, true);
  check('the granted supervisor now reads exactly their group\'s student',
    await idsAs(db, IDS.supervisorGranted, 'select id from public.enrollments'), [IDS.enrollmentInGroup]);
  check('the granted supervisor\'s RPC returns exactly their group\'s student',
    (await rpcAs(db, IDS.supervisorGranted)).ids, [IDS.enrollmentInGroup]);
  check('a group-scoped grant on a group that does not exist is refused',
    String(missingGroup.message).includes('scope_not_found'), true);
  // Owner decision 2026-12-21: the manage key stays creatable at group scope.
  // The desk narrows the controls; the grant itself is allowed.
  check('admin can still grant enrollments.manage on a real group',
    (await grantAsAdmin(db, IDS.supervisorGranted, 'enrollments.manage', 'group', IDS.groupScoped)).ok, true);
  check('an unenforceable scope for enrollments.manage is still refused',
    String((await grantAsAdmin(db, IDS.supervisorGranted, 'enrollments.manage', 'trainer', IDS.admin)).message)
      .includes('invalid_scope_for_key'), true);
}

// --- Policy-dependent expectation. -----------------------------------------
const rpc = await rpcAs(db, IDS.supervisor);
const direct = await idsAs(db, IDS.supervisor, 'select id from public.enrollments');
console.log(`observed: supervisor RPC ${rpc.ok ? `ok (${rpc.ids.length} rows)` : `refused: ${rpc.message}`}`);
console.log(`observed: supervisor direct read ${direct.length} rows\n`);

if (OPTION === 'base' || OPTION === '2') {
  // Defect / refusal: a group-scoped students.view row opens nothing.
  check('supervisor sees no enrollment (group-scoped row is not honoured)',
    direct, []);
  check('supervisor RPC is refused with one clear message', rpc.ok, false);
} else {
  // Options 1 and 3: the supervisor sees exactly their own group's student.
  check('supervisor sees exactly the student in their group',
    direct, [IDS.enrollmentInGroup]);
  check('supervisor RPC returns exactly the student in their group',
    rpc.ids, [IDS.enrollmentInGroup]);
  check('supervisor RPC does not error', rpc.ok, true);
}

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} cases PASSED`);
if (failed.length > 0) process.exit(1);
