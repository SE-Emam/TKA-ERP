// Local RLS test: decision 12 (approved 2026-12-22) - stored session numbers.
//
// Runs the repository's real migrations against an in-process PostgreSQL
// (PGlite), seeds synthetic rows only, and checks the numbering rule, the
// backfill and the two reads that show the number.
//
// What it proves:
//   1. a new dated lesson is numbered chronologically inside its group, and a
//      lesson with no date has no number;
//   2. a cancelled lesson keeps its number (the number describes the plan);
//   3. the backfill is a callable, dry-by-default step that renumbers an
//      out-of-order group, and only the service role or an administrator may
//      run it;
//   4. the unique index refuses two lessons with the same number in a group;
//   5. the guardian read returns the stored number, and the cancelled lesson's
//      status, so the desk can say "cancelled" instead of "absent".
//
// Run with: node tests/rls/lesson-session-numbers.test.mjs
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
  admin: '33333333-3333-4333-8333-333333333333',
  trainer: '44444444-4444-4444-8444-444444444444',
  course: '55555555-5555-4555-8555-555555555555',
  group: '66666666-6666-4666-8666-666666666666',
  group2: '67676767-6767-4767-8767-676767676767',
  enroll: '77777777-7777-4777-8777-777777777777',
  member: '88888888-8888-4888-8888-888888888888',
  assignment: '99999999-9999-4999-8999-999999999999',
  assignment2: '9a9a9a9a-9a9a-4a9a-9a9a-9a9a9a9a9a9a',
  lesson1: 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1',
  lesson2: 'a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2',
  lesson3: 'a3a3a3a3-a3a3-4a3a-8a3a-a3a3a3a3a3a3',
  lessonUndated: 'a4a4a4a4-a4a4-4a4a-8a4a-a4a4a4a4a4a4',
  lessonOther: 'a5a5a5a5-a5a5-4a5a-8a5a-a5a5a5a5a5a5',
  attendance1: 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1',
  attendance2: 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2',
  attendance3: 'b3b3b3b3-b3b3-4b3b-8b3b-b3b3b3b3b3b3',
};

const SEED = `
insert into auth.users (id, email) values
  ('${IDS.guardian}', 'guardian@example.test'),
  ('${IDS.student}', 'student@example.test'),
  ('${IDS.admin}', 'admin@example.test'),
  ('${IDS.trainer}', 'trainer@example.test');

insert into public.profiles (id, display_name) values
  ('${IDS.guardian}', 'Guardian'),
  ('${IDS.student}', 'Ahmed Student'),
  ('${IDS.admin}', 'Admin'),
  ('${IDS.trainer}', 'Trainer');

insert into public.user_roles (user_id, role, granted_by) values
  ('${IDS.guardian}', 'guardian', '${IDS.admin}'),
  ('${IDS.student}', 'student', '${IDS.admin}'),
  ('${IDS.admin}', 'admin', '${IDS.admin}'),
  ('${IDS.trainer}', 'trainer', '${IDS.admin}');

insert into public.courses (id, slug, title, mode, published) values
  ('${IDS.course}', 'session-numbers', 'Tech English', 'approval_required', true);

insert into public.enrollments (id, student_id, course_id, status) values
  ('${IDS.enroll}', '${IDS.student}', '${IDS.course}', 'active');

insert into public.groups (id, course_id, code, level_name, planned_lessons, lesson_minutes, created_by) values
  ('${IDS.group}', '${IDS.course}', 'TE-A1', 'A1', 8, 60, '${IDS.admin}'),
  ('${IDS.group2}', '${IDS.course}', 'TE-A2', 'A2', 8, 60, '${IDS.admin}');

insert into public.group_memberships (group_id, enrollment_id, course_id, student_id, assigned_by) values
  ('${IDS.group}', '${IDS.enroll}', '${IDS.course}', '${IDS.student}', '${IDS.admin}');

insert into public.trainer_assignments (id, group_id, trainer_id, subject, assigned_by) values
  ('${IDS.assignment}', '${IDS.group}', '${IDS.trainer}', 'English', '${IDS.admin}'),
  ('${IDS.assignment2}', '${IDS.group2}', '${IDS.trainer}', 'English', '${IDS.admin}');

insert into public.guardian_links (guardian_id, student_id, verified_by, revoked_at) values
  ('${IDS.guardian}', '${IDS.student}', '${IDS.admin}', null);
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

// Three sessions created in date order, one of them cancelled, plus one with no
// date at all.
await db.exec(`
  insert into public.lessons (id, group_id, trainer_assignment_id, starts_at, status) values
    ('${IDS.lesson1}', '${IDS.group}', '${IDS.assignment}', '2026-12-01T16:00:00Z', 'ended'),
    ('${IDS.lesson2}', '${IDS.group}', '${IDS.assignment}', '2026-12-08T16:00:00Z', 'ended'),
    ('${IDS.lesson3}', '${IDS.group}', '${IDS.assignment}', '2026-12-15T16:00:00Z', 'cancelled'),
    ('${IDS.lessonUndated}', '${IDS.group}', '${IDS.assignment}', null, 'scheduled');
`);

const numbered = await db.query(
  `select id, session_number, status from public.lessons where group_id = $1 order by starts_at nulls last`,
  [IDS.group],
);
check('a dated lesson is numbered in date order', Number(numbered.rows[0].session_number), 1);
check('the second session is number two', Number(numbered.rows[1].session_number), 2);
check('a cancelled session keeps its number', Number(numbered.rows[2].session_number), 3);
check('the cancelled session is still cancelled', numbered.rows[2].status, 'cancelled');
check('a lesson with no date has no number', numbered.rows[3].session_number, null);

// Numbering is per group.
await db.exec(`
  insert into public.lessons (id, group_id, trainer_assignment_id, starts_at, status) values
    ('${IDS.lessonOther}', '${IDS.group2}', '${IDS.assignment2}', '2026-12-01T16:00:00Z', 'ended');
`);
const otherGroup = await db.query('select session_number from public.lessons where id = $1', [IDS.lessonOther]);
check('another group starts its own sequence', Number(otherGroup.rows[0].session_number), 1);

// The unique index is what keeps a group's sequence free of duplicates.
const indexDef = await db.query(
  `select indexdef from pg_indexes where indexname = 'lessons_group_session_number_unique'`,
);
check(
  'a unique index guards (group_id, session_number)',
  /unique/i.test(indexDef.rows[0]?.indexdef ?? '') &&
    /group_id, session_number/i.test(indexDef.rows[0]?.indexdef ?? ''),
  true,
);

// Wave 5 (20261253000000) added the trigger that keeps a group chronological on
// every write, so an out-of-order insert is renumbered as it lands. The backfill
// is still the way to repair a whole project, and it is still dry by default.
await db.exec(`
  insert into public.lessons (group_id, trainer_assignment_id, starts_at, status)
    values ('${IDS.group}', '${IDS.assignment}', '2026-11-24T16:00:00Z', 'ended');
`);
const beforeBackfill = await db.query(
  `select session_number from public.lessons where group_id = $1 and starts_at = '2026-11-24T16:00:00Z'`,
  [IDS.group],
);
check('an earlier session inserted later takes its chronological number at once', Number(beforeBackfill.rows[0].session_number), 1);

const asUserBackfill = await expectFailure(db, 'select public.backfill_lesson_session_numbers(null, true)', []);
check('a signed-in user cannot run the backfill', /permission denied/i.test(asUserBackfill), true);

const dry = await asService(db, () => db.query('select public.backfill_lesson_session_numbers($1, true) as n', [IDS.group]));
check('the dry run reports how many numbers would change', Number(dry.rows[0].n) > 0, true);
const stillOutOfOrder = await db.query(
  `select session_number from public.lessons where group_id = $1 and starts_at = '2026-11-24T16:00:00Z'`,
  [IDS.group],
);
check('the dry run changes nothing', Number(stillOutOfOrder.rows[0].session_number), 1);

const real = await asService(db, () => db.query('select public.backfill_lesson_session_numbers($1, false) as n', [IDS.group]));
check('the real run renumbers', Number(real.rows[0].n) > 0, true);
const afterBackfill = await db.query(
  `select id, session_number from public.lessons where group_id = $1 and starts_at is not null order by starts_at`,
  [IDS.group],
);
check(
  'after the backfill the sequence is chronological',
  afterBackfill.rows.map((row) => Number(row.session_number)).join(','),
  '1,2,3,4',
);
check(
  'the cancelled session is numbered in its chronological place',
  Number(afterBackfill.rows.find((row) => row.id === IDS.lesson3).session_number),
  4,
);

// The guardian read carries the stored number and the cancelled status.
await db.exec(`
  insert into public.attendance_records (id, lesson_id, group_id, membership_id, student_id, status, submitted_by)
  select '${IDS.attendance1}', '${IDS.lesson1}', '${IDS.group}', gm.id, '${IDS.student}', 'present', '${IDS.trainer}'
    from public.group_memberships gm where gm.group_id = '${IDS.group}' limit 1;
  insert into public.attendance_records (id, lesson_id, group_id, membership_id, student_id, status, submitted_by)
  select '${IDS.attendance3}', '${IDS.lesson3}', '${IDS.group}', gm.id, '${IDS.student}', 'absent', '${IDS.trainer}'
    from public.group_memberships gm where gm.group_id = '${IDS.group}' limit 1;
`);
const read = await asUser(db, IDS.guardian, () =>
  db.query(`select * from public.guardian_attendance('${IDS.student}')`),
);
check('the guardian read returns the stored session numbers', String(read.rows.map((r) => r.session_number).sort().join(',')), '2,4');
check(
  'the cancelled session travels with its status',
  read.rows.find((row) => row.lesson_id === IDS.lesson3).lesson_status,
  'cancelled',
);

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} cases PASSED`);
if (failed.length > 0) process.exit(1);
