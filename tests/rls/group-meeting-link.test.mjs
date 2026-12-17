// Local RLS test: get_group_meeting_link must ignore a revoked guardian link.
//
// Phase 0 audit 2026-12-17, decision 7 (approved by the owner). The test runs
// the repository's real migrations, in order, against an in-process PostgreSQL
// (PGlite) with a stubbed auth.uid(), then calls the RPC as the authenticated
// role so the function's own authorisation runs.
//
// It proves both halves:
//   1. a guardian whose link was revoked is refused (no meeting link);
//   2. an active guardian of a student in the group gets the link.
//
// The fixture and the migration runner are deliberately self-contained rather
// than shared with tests/rls/guardian-revocation.test.mjs, so each patch
// applies on its own.
//
// Run with: node tests/rls/group-meeting-link.test.mjs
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
  studentLinked: '33333333-3333-4333-8333-333333333333',
  studentOther: '44444444-4444-4444-8444-444444444444',
  outsider: '55555555-5555-4555-8555-555555555555',
  admin: '66666666-6666-4666-8666-666666666666',
  course: '77777777-7777-4777-8777-777777777777',
  group: '88888888-8888-4888-8888-888888888888',
  enrollmentLinked: '99999999-9999-4999-8999-999999999999',
  enrollmentOther: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  membershipLinked: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  membershipOther: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
};

const MEETING_URL = 'https://teams.microsoft.com/l/meetup-join/rls-test';

const SEED = `
insert into auth.users (id, email) values
  ('${IDS.guardianActive}', 'guardian.active@tka.test'),
  ('${IDS.guardianRevoked}', 'guardian.revoked@tka.test'),
  ('${IDS.studentLinked}', 'student.linked@tka.test'),
  ('${IDS.studentOther}', 'student.other@tka.test'),
  ('${IDS.outsider}', 'student.outsider@tka.test'),
  ('${IDS.admin}', 'admin@tka.test');

insert into public.profiles (id, display_name) values
  ('${IDS.guardianActive}', 'Guardian Active'),
  ('${IDS.guardianRevoked}', 'Guardian Revoked'),
  ('${IDS.studentLinked}', 'Student Linked'),
  ('${IDS.studentOther}', 'Student Other'),
  ('${IDS.outsider}', 'Student Outsider'),
  ('${IDS.admin}', 'Admin');

insert into public.user_roles (user_id, role, granted_by) values
  ('${IDS.guardianActive}', 'guardian', '${IDS.admin}'),
  ('${IDS.guardianRevoked}', 'guardian', '${IDS.admin}'),
  ('${IDS.studentLinked}', 'student', '${IDS.admin}'),
  ('${IDS.studentOther}', 'student', '${IDS.admin}'),
  ('${IDS.outsider}', 'student', '${IDS.admin}'),
  ('${IDS.admin}', 'admin', '${IDS.admin}');

insert into public.courses (id, slug, title, mode, published)
  values ('${IDS.course}', 'meeting-link-test-course', 'Meeting link test course', 'approval_required', true);

insert into public.enrollments (id, student_id, course_id, status) values
  ('${IDS.enrollmentLinked}', '${IDS.studentLinked}', '${IDS.course}', 'active'),
  ('${IDS.enrollmentOther}', '${IDS.studentOther}', '${IDS.course}', 'active');

insert into public.groups
  (id, course_id, code, level_name, planned_lessons, lesson_minutes, created_by,
   meeting_provider, meeting_url, meeting_updated_at, meeting_updated_by)
values
  ('${IDS.group}', '${IDS.course}', 'RLS-M1', 'Level 1', 8, 60, '${IDS.admin}',
   'teams', '${MEETING_URL}', now(), '${IDS.admin}');

insert into public.group_memberships (id, group_id, enrollment_id, course_id, student_id, assigned_by) values
  ('${IDS.membershipLinked}', '${IDS.group}', '${IDS.enrollmentLinked}', '${IDS.course}', '${IDS.studentLinked}', '${IDS.admin}'),
  ('${IDS.membershipOther}', '${IDS.group}', '${IDS.enrollmentOther}', '${IDS.course}', '${IDS.studentOther}', '${IDS.admin}');

-- One link active, one revoked. Both guardians keep the guardian role, so the
-- revoked_at predicate is the only thing that can refuse the second one.
insert into public.guardian_links (guardian_id, student_id, verified_by, revoked_at) values
  ('${IDS.guardianActive}', '${IDS.studentLinked}', '${IDS.admin}', null),
  ('${IDS.guardianRevoked}', '${IDS.studentOther}', '${IDS.admin}', now());
`;

const results = [];
function check(name, pass, detail) {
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

try {
  await db.exec(SEED);
} catch (error) {
  console.error(`FAIL seeding the fixture: ${error.message}`);
  process.exit(1);
}
console.log('seeded a group with a meeting link, one active guardian and one revoked\n');

async function callAs(userId) {
  await db.exec('reset role');
  await db.exec(`select set_config('request.jwt.claims', '{"sub":"${userId}"}', false)`);
  await db.exec('set role authenticated');
  try {
    const { rows } = await db.query(`select * from public.get_group_meeting_link('${IDS.group}')`);
    await db.exec('reset role');
    return { ok: true, rows };
  } catch (error) {
    await db.exec('reset role');
    return { ok: false, error: String(error.message) };
  }
}

// Half 2 first: the active guardian gets the link.
const active = await callAs(IDS.guardianActive);
check('active guardian gets the meeting link',
  active.ok && active.rows.length === 1 && active.rows[0].meeting_url === MEETING_URL,
  active.ok ? `${active.rows.length} row(s)` : active.error);

// Half 1: the revoked guardian is refused.
const revoked = await callAs(IDS.guardianRevoked);
check('revoked guardian is refused the meeting link',
  !revoked.ok && /not authorized/.test(revoked.error ?? ''),
  revoked.ok ? `got ${revoked.rows.length} row(s) — LEAK` : revoked.error);

// The member branch still works, and an unrelated account is still refused.
const member = await callAs(IDS.studentLinked);
check('a student in the group still gets the link',
  member.ok && member.rows.length === 1 && member.rows[0].meeting_url === MEETING_URL,
  member.ok ? `${member.rows.length} row(s)` : member.error);

const outsider = await callAs(IDS.outsider);
check('an unrelated account is still refused',
  !outsider.ok && /not authorized/.test(outsider.error ?? ''),
  outsider.ok ? `got ${outsider.rows.length} row(s)` : outsider.error);

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} cases PASSED`);
if (failed.length > 0) process.exit(1);
