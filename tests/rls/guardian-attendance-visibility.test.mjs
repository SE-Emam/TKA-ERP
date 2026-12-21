// Local RLS test: what a guardian may read, and specifically that the guardian
// desk has no attendance path today.
//
// Why this exists: QA defect D-T5 found the guardian attendance tab rendering
// hard-coded demo rows. Replacing them with the linked student's real
// attendance is not a query change - it needs a read policy that does not exist
// yet. This test runs the repository's real migrations against an in-process
// PostgreSQL (PGlite, the same engine as the hosted database) with a stubbed
// auth.uid(), seeds synthetic rows, and proves:
//
//   1. an active guardian reads the linked student's link and enrollment;
//   2. the same guardian reads ZERO attendance_records, even for a lesson of
//      the linked student's own group - there is no guardian read policy;
//   3. the student reads their own attendance row (control that the row exists
//      and the table is readable when a policy grants it);
//   4. the assigned trainer reads the same row.
//
// Run with: node tests/rls/guardian-attendance-visibility.test.mjs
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
  student: '33333333-3333-4333-8333-333333333333',
  trainer: '55555555-5555-4555-8555-555555555555',
  admin: '66666666-6666-4666-8666-666666666666',
  course: '77777777-7777-4777-8777-777777777777',
  group: '88888888-8888-4888-8888-888888888888',
  enrollment: '99999999-9999-4999-8999-999999999999',
  membership: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  assignment: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  lesson: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
  attendance: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
};

const SEED = `
insert into auth.users (id, email) values
  ('${IDS.guardian}', 'guardian@tka.test'),
  ('${IDS.student}', 'student@tka.test'),
  ('${IDS.trainer}', 'trainer@tka.test'),
  ('${IDS.admin}', 'admin@tka.test');

insert into public.profiles (id, display_name) values
  ('${IDS.guardian}', 'Guardian'),
  ('${IDS.student}', 'Student'),
  ('${IDS.trainer}', 'Trainer'),
  ('${IDS.admin}', 'Admin');

insert into public.user_roles (user_id, role, granted_by) values
  ('${IDS.guardian}', 'guardian', '${IDS.admin}'),
  ('${IDS.student}', 'student', '${IDS.admin}'),
  ('${IDS.trainer}', 'trainer', '${IDS.admin}'),
  ('${IDS.admin}', 'admin', '${IDS.admin}');

insert into public.courses (id, slug, title, mode, published)
  values ('${IDS.course}', 'attendance-visibility', 'Tech English', 'approval_required', true);

insert into public.enrollments (id, student_id, course_id, status) values
  ('${IDS.enrollment}', '${IDS.student}', '${IDS.course}', 'active');

insert into public.groups (id, course_id, code, level_name, planned_lessons, lesson_minutes, created_by)
  values ('${IDS.group}', '${IDS.course}', 'TE-1', 'A1', 8, 60, '${IDS.admin}');

insert into public.group_memberships (id, group_id, enrollment_id, course_id, student_id, assigned_by) values
  ('${IDS.membership}', '${IDS.group}', '${IDS.enrollment}', '${IDS.course}', '${IDS.student}', '${IDS.admin}');

insert into public.trainer_assignments (id, group_id, trainer_id, subject, assigned_by)
  values ('${IDS.assignment}', '${IDS.group}', '${IDS.trainer}', 'English', '${IDS.admin}');

insert into public.lessons (id, group_id, trainer_assignment_id, starts_at, status)
  values ('${IDS.lesson}', '${IDS.group}', '${IDS.assignment}', '2026-12-21T16:00:00Z', 'ended');

insert into public.attendance_records
  (id, lesson_id, group_id, membership_id, student_id, status, submitted_by) values
  ('${IDS.attendance}', '${IDS.lesson}', '${IDS.group}', '${IDS.membership}', '${IDS.student}', 'present', '${IDS.trainer}');

insert into public.guardian_links (guardian_id, student_id, verified_by, revoked_at) values
  ('${IDS.guardian}', '${IDS.student}', '${IDS.admin}', null);
`;

const results = [];
function check(name, actual, expected) {
  const pass = actual === expected;
  results.push({ name, pass });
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
console.log('seeded one guardian link, one enrollment, one attendance row\n');

check('guardian sees the active link',
  await countAs(db, IDS.guardian, 'select count(*)::int as n from public.guardian_links'), 1);
check('guardian sees the linked enrollment',
  await countAs(db, IDS.guardian, 'select count(*)::int as n from public.enrollments'), 1);
check('guardian sees NO attendance rows (no guardian read policy)',
  await countAs(db, IDS.guardian, 'select count(*)::int as n from public.attendance_records'), 0);
check('the attendance row exists: the student reads their own',
  await countAs(db, IDS.student, 'select count(*)::int as n from public.attendance_records'), 1);
check('the assigned trainer reads the same row',
  await countAs(db, IDS.trainer, 'select count(*)::int as n from public.attendance_records'), 1);

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} cases PASSED`);
if (failed.length > 0) process.exit(1);
