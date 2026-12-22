// Local RLS test: guardian decisions 9, 10 and 11 (approved 2026-12-22).
//
// Runs the repository's real migrations against an in-process PostgreSQL
// (PGlite), seeds synthetic rows only, and queries as the `authenticated` role.
//
// What it proves:
//   decision 9  - a guardian reads their own profile row only; an ACTIVELY
//                 linked student's NAME comes from guardian_linked_student_names()
//                 and nowhere else; a revoked link reads no name;
//   decision 10 - the single-link index is gone: one guardian may hold active
//                 links to two students, still only one live link per pair, and
//                 every link write is audited. The additional-link request shape
//                 exists but is refused while its policy switch is off, and no
//                 function turns the switch on;
//   decision 11 - the attendance read returns the whole history across groups
//                 and dates, with no window.
//
// Run with: node tests/rls/guardian-names-and-links.test.mjs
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
  guardianRevoked: '12121212-1212-4212-8212-121212121212',
  student1: '22222222-2222-4222-8222-222222222222',
  student2: '23232323-2323-4323-8323-232323232323',
  stranger: '24242424-2424-4424-8424-242424242424',
  admin: '33333333-3333-4333-8333-333333333333',
  trainer: '44444444-4444-4444-8444-444444444444',
  course: '55555555-5555-4555-8555-555555555555',
  groupA: '66666666-6666-4666-8666-666666666666',
  groupB: '67676767-6767-4767-8767-676767676767',
  enroll1: '77777777-7777-4777-8777-777777777777',
  enroll2: '78787878-7878-4878-8878-787878787878',
  memberA: '88888888-8888-4888-8888-888888888888',
  memberB: '89898989-8989-4989-8989-898989898989',
  assignmentA: '99999999-9999-4999-8999-999999999999',
  assignmentB: '9a9a9a9a-9a9a-4a9a-9a9a-9a9a9a9a9a9a',
  lessonOld: 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1',
  lessonMid: 'a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2',
  lessonB: 'a3a3a3a3-a3a3-4a3a-8a3a-a3a3a3a3a3a3',
  attOld: 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1',
  attMid: 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2',
  attB: 'b3b3b3b3-b3b3-4b3b-8b3b-b3b3b3b3b3b3',
};

const SEED = `
insert into auth.users (id, email) values
  ('${IDS.guardian}', 'guardian@tka.test'),
  ('${IDS.guardianRevoked}', 'guardian.revoked@tka.test'),
  ('${IDS.student1}', 'student1@tka.test'),
  ('${IDS.student2}', 'student2@tka.test'),
  ('${IDS.stranger}', 'stranger@tka.test'),
  ('${IDS.admin}', 'admin@tka.test'),
  ('${IDS.trainer}', 'trainer@tka.test');

insert into public.profiles (id, display_name) values
  ('${IDS.guardian}', 'Guardian'),
  ('${IDS.guardianRevoked}', 'Revoked Guardian'),
  ('${IDS.student1}', 'Ahmed Student'),
  ('${IDS.student2}', 'Mona Student'),
  ('${IDS.stranger}', 'Stranger Student'),
  ('${IDS.admin}', 'Admin'),
  ('${IDS.trainer}', 'Trainer');

insert into public.user_roles (user_id, role, granted_by) values
  ('${IDS.guardian}', 'guardian', '${IDS.admin}'),
  ('${IDS.guardianRevoked}', 'guardian', '${IDS.admin}'),
  ('${IDS.student1}', 'student', '${IDS.admin}'),
  ('${IDS.student2}', 'student', '${IDS.admin}'),
  ('${IDS.stranger}', 'student', '${IDS.admin}'),
  ('${IDS.admin}', 'admin', '${IDS.admin}'),
  ('${IDS.trainer}', 'trainer', '${IDS.admin}');

insert into public.courses (id, slug, title, mode, published) values
  ('${IDS.course}', 'names-and-links', 'Tech English', 'approval_required', true);

insert into public.enrollments (id, student_id, course_id, status) values
  ('${IDS.enroll1}', '${IDS.student1}', '${IDS.course}', 'active'),
  ('${IDS.enroll2}', '${IDS.student2}', '${IDS.course}', 'active');

insert into public.groups (id, course_id, code, level_name, planned_lessons, lesson_minutes, created_by) values
  ('${IDS.groupA}', '${IDS.course}', 'TE-A1', 'A1', 8, 60, '${IDS.admin}'),
  ('${IDS.groupB}', '${IDS.course}', 'TE-A2', 'A2', 8, 60, '${IDS.admin}');

insert into public.group_memberships (id, group_id, enrollment_id, course_id, student_id, assigned_by) values
  ('${IDS.memberA}', '${IDS.groupA}', '${IDS.enroll1}', '${IDS.course}', '${IDS.student1}', '${IDS.admin}'),
  ('${IDS.memberB}', '${IDS.groupB}', '${IDS.enroll2}', '${IDS.course}', '${IDS.student2}', '${IDS.admin}');

insert into public.trainer_assignments (id, group_id, trainer_id, subject, assigned_by) values
  ('${IDS.assignmentA}', '${IDS.groupA}', '${IDS.trainer}', 'English', '${IDS.admin}'),
  ('${IDS.assignmentB}', '${IDS.groupB}', '${IDS.trainer}', 'English', '${IDS.admin}');

-- An old session, a recent one in the same group, and one in the second group:
-- the whole history must come back (decision 11).
insert into public.lessons (id, group_id, trainer_assignment_id, starts_at, status) values
  ('${IDS.lessonOld}', '${IDS.groupA}', '${IDS.assignmentA}', '2025-09-01T16:00:00Z', 'ended'),
  ('${IDS.lessonMid}', '${IDS.groupA}', '${IDS.assignmentA}', '2026-12-14T16:00:00Z', 'ended'),
  ('${IDS.lessonB}', '${IDS.groupB}', '${IDS.assignmentB}', '2026-11-02T16:00:00Z', 'ended');

insert into public.attendance_records (id, lesson_id, group_id, membership_id, student_id, status, submitted_by) values
  ('${IDS.attOld}', '${IDS.lessonOld}', '${IDS.groupA}', '${IDS.memberA}', '${IDS.student1}', 'absent', '${IDS.trainer}'),
  ('${IDS.attMid}', '${IDS.lessonMid}', '${IDS.groupA}', '${IDS.memberA}', '${IDS.student1}', 'present', '${IDS.trainer}'),
  ('${IDS.attB}', '${IDS.lessonB}', '${IDS.groupB}', '${IDS.memberB}', '${IDS.student2}', 'present', '${IDS.trainer}');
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

// One active link, and one that was revoked before the test starts.
try {
  await db.exec(SEED);
  await db.exec(`
    insert into public.guardian_links (guardian_id, student_id, verified_by, revoked_at) values
      ('${IDS.guardian}', '${IDS.student1}', '${IDS.admin}', null),
      ('${IDS.guardianRevoked}', '${IDS.student1}', '${IDS.admin}', '2026-12-01T10:00:00Z');`);
} catch (error) {
  console.error(`FAIL seeding the fixture: ${error.message}`);
  process.exit(1);
}
console.log('seeded one active link, one revoked link, three sessions in two groups\n');

// --- decision 9: the linked student's name, tightened 2026-12-22 -----------
// The row policy that let a guardian read a whole profile row is gone. A
// guardian reads their own row, and the linked students' NAMES come from
// guardian_linked_student_names() - two columns, nothing else.
const ownProfile = await asUser(db, IDS.guardian, () => db.query('select id, display_name from public.profiles'));
check('a guardian reads their own profile row only', ownProfile.rows.length, 1);
check('and it is their own', ownProfile.rows[0].display_name, 'Guardian');
check(
  'the linked student profile row is no longer readable through the API',
  ownProfile.rows.some((row) => row.display_name === 'Ahmed Student'),
  false,
);

const linkedNames = await asUser(db, IDS.guardian, () => db.query('select * from public.guardian_linked_student_names()'));
check('the name function returns the linked student', linkedNames.rows.length, 1);
check('with the display name', linkedNames.rows[0].display_name, 'Ahmed Student');
check('and exactly two columns', Object.keys(linkedNames.rows[0]).sort().join(','), 'display_name,student_id');
check(
  'a student the guardian is not linked to is not named',
  linkedNames.rows.some((row) => row.display_name === 'Mona Student' || row.display_name === 'Stranger Student'),
  false,
);

const revokedNames = await asUser(db, IDS.guardianRevoked, () => db.query('select display_name from public.profiles'));
check('a revoked link reads no student name', revokedNames.rows.length, 1);
check('the revoked guardian still reads only their own profile', revokedNames.rows[0].display_name, 'Revoked Guardian');
const revokedRpc = await asUser(db, IDS.guardianRevoked, () => db.query('select * from public.guardian_linked_student_names()'));
check('a revoked link gets no name from the function either', revokedRpc.rows.length, 0);
const strangerRpc = await asUser(db, IDS.student2, () => db.query('select * from public.guardian_linked_student_names()'));
check('a student calling the function gets nothing', strangerRpc.rows.length, 0);

// --- decision 10: more than one linked student ----------------------------
// Links are written with the table privilege the service role holds, which is
// how an administrator creates one today; `authenticated` has no insert grant.
let secondLink = 'NO ERROR';
try {
  await db.exec(`insert into public.guardian_links (guardian_id, student_id, verified_by)
                 values ('${IDS.guardian}', '${IDS.student2}', '${IDS.admin}')`);
} catch (error) {
  secondLink = String(error.message);
}
check('a second active link for the same guardian is allowed', secondLink, 'NO ERROR');

let duplicate = '';
try {
  await db.exec(`insert into public.guardian_links (guardian_id, student_id, verified_by)
                 values ('${IDS.guardian}', '${IDS.student1}', '${IDS.admin}')`);
} catch (error) {
  duplicate = String(error.message);
}
check('a duplicate live link for the same student is still refused', /duplicate key|one_active_link_per_guardian_student/i.test(duplicate), true);

const afterSecond = await asUser(db, IDS.guardian, () => db.query('select count(*)::int as n from public.profiles'));
check('a second live link does not open a second profile row', Number(afterSecond.rows[0].n), 1);
const afterSecondNames = await asUser(db, IDS.guardian, () => db.query('select * from public.guardian_linked_student_names()'));
check('the function names both linked students', afterSecondNames.rows.length, 2);

const links = await db.query(`select count(*)::int as n from public.guardian_links where guardian_id = $1 and revoked_at is null`, [IDS.guardian]);
check('two active links exist for that guardian', Number(links.rows[0].n), 2);

// Every link write is audited, including the admin's direct insert.
const created = await db.query(`select count(*)::int as n from public.audit_events where action_key = 'guardian.link_created'`);
check('each link creation writes an audit event', Number(created.rows[0].n), 3);
await db.exec(`update public.guardian_links set revoked_at = now() where guardian_id = '${IDS.guardian}' and student_id = '${IDS.student2}'`);
const revokedAudit = await db.query(`select count(*)::int as n from public.audit_events where action_key = 'guardian.link_revoked'`);
check('revoking a link writes an audit event', Number(revokedAudit.rows[0].n), 1);
const afterRevokeNames = await asUser(db, IDS.guardian, () => db.query('select count(*)::int as n from public.profiles'));
check('after revoking the second link no student profile row is readable', Number(afterRevokeNames.rows[0].n), 1);
const afterRevokeRpc = await asUser(db, IDS.guardian, () => db.query('select * from public.guardian_linked_student_names()'));
check('and the function names only the link that is still live', afterRevokeRpc.rows.length, 1);
check('the name it returns is the live link', afterRevokeRpc.rows[0].display_name, 'Ahmed Student');

// --- decision 10: the request shape, and the switch -------------------------
// Wave 5 (20261251000000) turns the switch ON: Emam approved decision 10 on
// 2026-12-22. This block used to assert the switch shipped off; it now asserts
// the approved behaviour - a guardian may ask, an administrator decides, and
// the old uuid-taking signature is gone.
const policy = await db.query('select additional_links_enabled from public.guardian_link_policy');
check('the additional-link policy switch is ON', policy.rows[0].additional_links_enabled, true);

const oldSignature = await db.query(
  "select to_regprocedure('public.request_additional_guardian_link(uuid)') as fn, to_regprocedure('public.request_additional_guardian_link(text)') as live",
);
check('the uuid-only request signature is gone', oldSignature.rows[0].fn, null);
check('the reference-taking signature is the one that answers', oldSignature.rows[0].live !== null, true);

const request = await asUser(db, IDS.guardian, () =>
  db.query('select public.request_additional_guardian_link($1) as id', ['Stranger Student — TKA-STU-24242424']),
);
check('a guardian can ask for an additional link', typeof request.rows[0].id === 'string', true);

const requests = await db.query('select count(*)::int as n from public.guardian_link_requests');
check('the request was stored', Number(requests.rows[0].n), 1);
const requestAudit = await db.query(`select count(*)::int as n from public.audit_events where action_key = 'guardian.link_requested'`);
check('asking writes an audit event', Number(requestAudit.rows[0].n), 1);

const duplicateRequest = await expectFailure(db, IDS.guardian, 'select public.request_additional_guardian_link($1)', [
  'Another Student',
]);
check('a second pending request from the same guardian is refused', duplicateRequest.includes('request_already_pending'), true);

const nonAdminApproval = await expectFailure(db, IDS.guardian, 'select public.approve_guardian_link_request($1,$2,$3)', [
  request.rows[0].id,
  IDS.stranger,
  'approved',
]);
check('a guardian cannot approve their own request', nonAdminApproval.includes('not_authorized'), true);

const approval = await asUser(db, IDS.admin, () =>
  db.query('select public.approve_guardian_link_request($1,$2,$3,$4)', [request.rows[0].id, IDS.stranger, 'approved', null]),
);
check('an admin approves it and gets the new link id', /^[0-9a-f-]{36}$/.test(String(approval.rows[0].approve_guardian_link_request)), true);
const newLink = await db.query(
  `select count(*)::int as n from public.guardian_links where guardian_id = '${IDS.guardian}' and student_id = '${IDS.stranger}' and revoked_at is null`,
);
check('the link exists after approval', Number(newLink.rows[0].n), 1);
const approvalAudit = await db.query(`select count(*)::int as n from public.audit_events where action_key = 'guardian.link_request_approved'`);
check('the approval is audited', Number(approvalAudit.rows[0].n), 1);

const directRequests = await expectFailure(db, IDS.guardian, 'select count(*)::int as n from public.guardian_link_requests');
check('the request table has no direct read path', /permission denied/i.test(directRequests), true);
const directPolicy = await expectFailure(db, IDS.admin, 'select count(*)::int as n from public.guardian_link_policy');
check('the policy table has no direct read path', /permission denied/i.test(directPolicy), true);

// --- decision 11: the whole attendance history ----------------------------
const history = await asUser(db, IDS.guardian, () =>
  db.query(`select * from public.guardian_attendance('${IDS.student1}')`),
);
check('the guardian reads every session of the linked student', history.rows.length, 2);
check(
  'the oldest session (2025) is not cut off',
  history.rows.some((row) => new Date(row.lesson_starts_at).getUTCFullYear() === 2025),
  true,
);
check(
  'the newest session is the same read, with no window between them',
  String(
    history.rows
      .map((row) => new Date(row.lesson_starts_at).getUTCFullYear())
      .sort()
      .join(','),
  ),
  '2025,2026',
);
const otherStudentHistory = await expectFailure(db, IDS.guardian, `select * from public.guardian_attendance('${IDS.student2}')`);
check('the second student’s history is unreadable after revocation', otherStudentHistory.includes('not_linked'), true);

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} cases PASSED`);
if (failed.length > 0) process.exit(1);
