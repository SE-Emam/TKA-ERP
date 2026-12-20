// Local database test: approval is one transaction, and the intake counter counts.
//
// Approved registration plan rev 7 (2026-12-20), patch 1b:
//   * the per-source counter in front of the public intake (20261241000000);
//   * approval that binds the invited account, grants the student role and
//     enrols, in one transaction (20261242000000, owner decision D6).
//
// Runs the repository's real migrations, in order, against an in-process
// PostgreSQL (PGlite), then calls the functions as the roles that may call them.
//
// Run with: node tests/rls/admission-approval.test.mjs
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
alter role service_role bypassrls;
grant usage on schema auth to anon, authenticated, service_role;
`;

const IDS = {
  admin: '11111111-1111-4111-8111-111111111111',
  student: '22222222-2222-4222-8222-222222222222',
  otherStudent: '33333333-3333-4333-8333-333333333333',
  course: '44444444-4444-4444-8444-444444444444',
  group: '55555555-5555-4555-8555-555555555555',
  admissionPublic: '66666666-6666-4666-8666-666666666666',
  admissionNoAccount: '77777777-7777-4777-8777-777777777777',
  admissionBound: '88888888-8888-4888-8888-888888888888',
  admissionConflict: '99999999-9999-4999-8999-999999999999',
};

const results = [];
function check(name, pass, detail = '') {
  results.push({ name, pass });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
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

async function asRole(role, sql, userId = null) {
  await db.exec('reset role');
  if (userId) {
    await db.exec(`select set_config('request.jwt.claims', '{"sub":"${userId}"}', false)`);
  }
  await db.exec(`set role ${role}`);
  try {
    const { rows } = await db.query(sql);
    return { ok: true, rows };
  } catch (error) {
    return { ok: false, error: String(error.message) };
  } finally {
    await db.exec('reset role');
  }
}

async function scalar(sql, role = 'service_role', userId = null) {
  const result = await asRole(role, sql, userId);
  if (!result.ok) throw new Error(`${sql}: ${result.error}`);
  return Object.values(result.rows[0] ?? {})[0];
}

// --- fixture ---------------------------------------------------------------
await db.exec(`
  insert into auth.users (id, email) values
    ('${IDS.admin}', 'synthetic-admin@example.test'),
    ('${IDS.student}', 'synthetic-student@example.test'),
    ('${IDS.otherStudent}', 'synthetic-other@example.test');
  insert into public.user_roles (user_id, role) values ('${IDS.admin}', 'admin');
  insert into public.courses (id, slug, title, mode, published, min_age, max_age)
    values ('${IDS.course}', 'synthetic-course', 'Synthetic Course', 'approval_required', true, 8, 10);
  insert into public.groups (id, course_id, code, level_name, planned_lessons, lesson_minutes, created_by)
    values ('${IDS.group}', '${IDS.course}', 'SYN-01', 'Synthetic Level', 8, 60, '${IDS.admin}');
  insert into public.admissions (id, kind, course_id, status, study_mode, study_privacy)
    values
      ('${IDS.admissionPublic}', 'student_course', '${IDS.course}', 'pending', 'online', 'group'),
      ('${IDS.admissionNoAccount}', 'student_course', '${IDS.course}', 'pending', 'online', 'group'),
      ('${IDS.admissionBound}', 'student_course', '${IDS.course}', 'pending', 'online', 'group');
  insert into public.admissions (id, kind, course_id, status, applicant_user_id)
    values ('${IDS.admissionConflict}', 'student_course', '${IDS.course}', 'pending', '${IDS.student}');
`);
console.log('seeded a synthetic admin, a student, a course, a group and three applications\n');

// --- 1. the per-source counter --------------------------------------------
const hash = 'ab'.repeat(32);
const first = await scalar(`select public.admissions_source_hit('${hash}') as v`);
const second = await scalar(`select public.admissions_source_hit('${hash}') as v`);
check('the counter starts at one and counts up', Number(first) === 1 && Number(second) === 2,
  `${first}, ${second}`);

for (let i = 0; i < 6; i += 1) {
  await scalar(`select public.admissions_source_hit('${hash}') as v`);
}
const ninth = await scalar(`select public.admissions_source_hit('${hash}') as v`);
check('the ninth attempt from one source is over the limit of eight', Number(ninth) === 9, String(ninth));

const anonCounter = await asRole('anon', `select public.admissions_source_hit('${hash}') as v`);
check('an anonymous visitor cannot move the counter', !anonCounter.ok, anonCounter.error ?? '');

const badHash = await asRole('service_role', `select public.admissions_source_hit('abc') as v`);
check('a malformed source key is refused', !badHash.ok, badHash.error ?? '');

// --- 2. approval binds, grants and enrols in one transaction ---------------
const approved = await asRole(
  'authenticated',
  `select public.approve_and_enroll_admission('${IDS.admissionPublic}', '${IDS.group}', '${IDS.student}') as v`,
  IDS.admin,
);
check('an administrator approves a public application with the invited account', approved.ok,
  approved.error ?? '');

check('the admission is approved and bound to the invited account',
  (await scalar(`select status || '/' || applicant_user_id from public.admissions where id = '${IDS.admissionPublic}'`))
    === `approved/${IDS.student}`);
check('the student role is granted by the approval itself',
  Number(await scalar(`
    select count(*)::int as v from public.user_roles
    where user_id = '${IDS.student}' and role = 'student' and revoked_at is null
  `)) === 1);
check('the enrolment is active and points at the admission',
  (await scalar(`
    select status || '/' || admission_id from public.enrollments
    where student_id = '${IDS.student}' and course_id = '${IDS.course}'
  `)) === `active/${IDS.admissionPublic}`);
check('the student is placed in the chosen group',
  Number(await scalar(`
    select count(*)::int as v from public.group_memberships
    where student_id = '${IDS.student}' and group_id = '${IDS.group}' and ended_at is null
  `)) === 1);

// --- 3. the refusals ------------------------------------------------------
const again = await asRole(
  'authenticated',
  `select public.approve_and_enroll_admission('${IDS.admissionPublic}', '${IDS.group}', '${IDS.student}') as v`,
  IDS.admin,
);
check('a second approval of the same application is refused as not pending',
  !again.ok && /not pending/.test(again.error), again.error ?? '');

const noAccount = await asRole(
  'authenticated',
  `select public.approve_and_enroll_admission('${IDS.admissionNoAccount}', '${IDS.group}') as v`,
  IDS.admin,
);
check('an application with no account and no invited one is refused',
  !noAccount.ok && /admission_without_account/.test(noAccount.error), noAccount.error ?? '');

const notAdmin = await asRole(
  'authenticated',
  `select public.approve_and_enroll_admission('${IDS.admissionNoAccount}', '${IDS.group}', '${IDS.otherStudent}') as v`,
  IDS.student,
);
check('a student cannot approve anything', !notAdmin.ok && /not authorized/.test(notAdmin.error),
  notAdmin.error ?? '');

const boundOnce = await asRole(
  'authenticated',
  `select public.approve_and_enroll_admission('${IDS.admissionBound}', '${IDS.group}', '${IDS.otherStudent}') as v`,
  IDS.admin,
);
check('a public application is bound to the invited account once', boundOnce.ok, boundOnce.error ?? '');

const conflict = await asRole(
  'authenticated',
  `select public.approve_and_enroll_admission('${IDS.admissionConflict}', '${IDS.group}', '${IDS.otherStudent}') as v`,
  IDS.admin,
);
check('an application already bound to another account is refused as a conflict',
  !conflict.ok && /admission_account_conflict/.test(conflict.error), conflict.error ?? '');

// --- 4. the email lookup --------------------------------------------------
check('the email lookup answers the account id',
  (await scalar(`select public.user_id_by_email('SYNTHETIC-STUDENT@example.test') as v`)) === IDS.student);
const lookupAsUser = await asRole('authenticated', `select public.user_id_by_email('synthetic-student@example.test') as v`, IDS.student);
check('a signed-in user cannot look up an account by email', !lookupAsUser.ok, lookupAsUser.error ?? '');

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} cases PASSED`);
if (failed.length > 0) process.exit(1);
