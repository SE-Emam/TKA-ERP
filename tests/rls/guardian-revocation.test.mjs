// Local RLS test: the three guardian read policies must ignore a revoked link.
//
// Phase 0 audit 2026-12-17, decision 4 (approved by the owner). The test runs
// the repository's real migrations, in order, against an in-process PostgreSQL
// (PGlite, the same engine as the hosted database) with a stubbed `auth.uid()`,
// then queries as the `authenticated` role so row level security applies.
//
// It proves both halves the owner asked for:
//   1. a guardian whose link was revoked reads nothing: no link row, no
//      enrollments, no assessments;
//   2. an active guardian reads the linked student's rows and only those.
//
// Run with: npm run test:rls:local
// No network, no hosted project, no live data.
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const MIGRATIONS = join(ROOT, 'supabase/migrations');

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
  guardianActive: '11111111-1111-4111-8111-111111111111',
  guardianRevoked: '22222222-2222-4222-8222-222222222222',
  studentLinked: '33333333-3333-4333-8333-333333333333',
  studentOther: '44444444-4444-4444-8444-444444444444',
  trainer: '55555555-5555-4555-8555-555555555555',
  admin: '66666666-6666-4666-8666-666666666666',
  course: '77777777-7777-4777-8777-777777777777',
  group: '88888888-8888-4888-8888-888888888888',
  enrollmentLinked: '99999999-9999-4999-8999-999999999999',
  enrollmentOther: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  membershipLinked: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  membershipOther: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  assignment: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  assessmentLinked: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
  assessmentOther: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
};

const SEED = `
insert into auth.users (id, email) values
  ('${IDS.guardianActive}', 'guardian.active@tka.test'),
  ('${IDS.guardianRevoked}', 'guardian.revoked@tka.test'),
  ('${IDS.studentLinked}', 'student.linked@tka.test'),
  ('${IDS.studentOther}', 'student.other@tka.test'),
  ('${IDS.trainer}', 'trainer@tka.test'),
  ('${IDS.admin}', 'admin@tka.test');

insert into public.profiles (id, display_name) values
  ('${IDS.guardianActive}', 'Guardian Active'),
  ('${IDS.guardianRevoked}', 'Guardian Revoked'),
  ('${IDS.studentLinked}', 'Student Linked'),
  ('${IDS.studentOther}', 'Student Other'),
  ('${IDS.trainer}', 'Trainer'),
  ('${IDS.admin}', 'Admin');

insert into public.user_roles (user_id, role, granted_by) values
  ('${IDS.guardianActive}', 'guardian', '${IDS.admin}'),
  ('${IDS.guardianRevoked}', 'guardian', '${IDS.admin}'),
  ('${IDS.studentLinked}', 'student', '${IDS.admin}'),
  ('${IDS.studentOther}', 'student', '${IDS.admin}'),
  ('${IDS.trainer}', 'trainer', '${IDS.admin}'),
  ('${IDS.admin}', 'admin', '${IDS.admin}');

insert into public.courses (id, slug, title, mode, published)
  values ('${IDS.course}', 'rls-test-course', 'RLS test course', 'approval_required', true);

insert into public.enrollments (id, student_id, course_id, status) values
  ('${IDS.enrollmentLinked}', '${IDS.studentLinked}', '${IDS.course}', 'active'),
  ('${IDS.enrollmentOther}', '${IDS.studentOther}', '${IDS.course}', 'active');

insert into public.groups (id, course_id, code, level_name, planned_lessons, lesson_minutes, created_by)
  values ('${IDS.group}', '${IDS.course}', 'RLS-G1', 'Level 1', 8, 60, '${IDS.admin}');

insert into public.group_memberships (id, group_id, enrollment_id, course_id, student_id, assigned_by) values
  ('${IDS.membershipLinked}', '${IDS.group}', '${IDS.enrollmentLinked}', '${IDS.course}', '${IDS.studentLinked}', '${IDS.admin}'),
  ('${IDS.membershipOther}', '${IDS.group}', '${IDS.enrollmentOther}', '${IDS.course}', '${IDS.studentOther}', '${IDS.admin}');

insert into public.trainer_assignments (id, group_id, trainer_id, subject, assigned_by)
  values ('${IDS.assignment}', '${IDS.group}', '${IDS.trainer}', 'Robotics', '${IDS.admin}');

-- One link that is active, one that was revoked. Both guardians keep the
-- guardian role: the only thing that should stop the second one is revoked_at.
insert into public.guardian_links (guardian_id, student_id, verified_by, revoked_at) values
  ('${IDS.guardianActive}', '${IDS.studentLinked}', '${IDS.admin}', null),
  ('${IDS.guardianRevoked}', '${IDS.studentOther}', '${IDS.admin}', now());

insert into public.assessments
  (id, enrollment_id, trainer_id, score, components_version,
   student_id, course_id, group_id, membership_id, trainer_assignment_id)
values
  ('${IDS.assessmentLinked}', '${IDS.enrollmentLinked}', '${IDS.trainer}', 80, 'v1',
   '${IDS.studentLinked}', '${IDS.course}', '${IDS.group}', '${IDS.membershipLinked}', '${IDS.assignment}'),
  ('${IDS.assessmentOther}', '${IDS.enrollmentOther}', '${IDS.trainer}', 70, 'v1',
   '${IDS.studentOther}', '${IDS.course}', '${IDS.group}', '${IDS.membershipOther}', '${IDS.assignment}');
`;

const results = [];
function check(name, actual, expected) {
  const pass = actual === expected;
  results.push({ name, pass, actual, expected });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name} (got ${actual}, expected ${expected})`);
}

async function countAs(db, userId, sql) {
  await db.exec('reset role');
  await db.exec(`select set_config('request.jwt.claims', '{"sub":"${userId}"}', false)`);
  await db.exec('set role authenticated');
  const { rows } = await db.query(sql);
  await db.exec('reset role');
  return Number(rows[0].n);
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
console.log('seeded one active link and one revoked link\n');

// Half 1: the revoked guardian reads nothing.
check('revoked guardian sees no link row',
  await countAs(db, IDS.guardianRevoked, 'select count(*)::int as n from public.guardian_links'), 0);
check('revoked guardian sees no enrollments',
  await countAs(db, IDS.guardianRevoked, 'select count(*)::int as n from public.enrollments'), 0);
check('revoked guardian sees no assessments',
  await countAs(db, IDS.guardianRevoked, 'select count(*)::int as n from public.assessments'), 0);

// Half 2: the active guardian reads the linked student's rows, and only those.
check('active guardian sees exactly one link row',
  await countAs(db, IDS.guardianActive, 'select count(*)::int as n from public.guardian_links'), 1);
check('active guardian sees exactly one enrollment',
  await countAs(db, IDS.guardianActive, 'select count(*)::int as n from public.enrollments'), 1);
check('active guardian sees exactly one assessment',
  await countAs(db, IDS.guardianActive, 'select count(*)::int as n from public.assessments'), 1);
check('active guardian sees the linked student only',
  await countAs(db, IDS.guardianActive,
    `select count(*)::int as n from public.enrollments where student_id = '${IDS.studentOther}'`), 0);

// Control: an unrelated authenticated user reads nothing through these policies.
check('an unrelated student reads no guardian links',
  await countAs(db, IDS.studentLinked, 'select count(*)::int as n from public.guardian_links'), 0);

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} cases PASSED`);
if (failed.length > 0) process.exit(1);
