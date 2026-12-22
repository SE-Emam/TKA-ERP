// Local RLS test: the guardian absence-excuse service (item 1b, 2026-12-21).
//
// Runs the repository's real migrations, in order, against an in-process
// PostgreSQL (PGlite, the same engine as the hosted database) with a stubbed
// auth.uid(), seeds synthetic rows only, and calls the functions as the
// `authenticated` role so row level security applies.
//
// What it proves:
//   1. an active guardian stores one request for a real recorded absence, with
//      the reason trimmed, the student taken from the record and the caller as
//      the guardian - and the call writes one audit event;
//   2. the request changes no attendance row: the absence stays `absent`;
//   3. every refusal is refused: a session already attended, a session already
//      excused, a cancelled session, a session of a student the caller is not
//      linked to, a revoked link (including one revoked while signed in), a
//      non-guardian, and a duplicate live request;
//   4. a rejected request may be replaced - only a live one blocks a new one;
//   5. the table has no direct path: the guardian reads zero rows and cannot
//      insert; the reviewer's note is not in either function's projection;
//   6. the guardian's own read returns their rows only, and anon may call
//      neither function.
//
// Run with: node tests/rls/absence-excuse-submit.test.mjs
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
  trainer: '55555555-5555-4555-8555-555555555555',
  admin: '66666666-6666-4666-8666-666666666666',
  course: '77777777-7777-4777-8777-777777777777',
  group: '88888888-8888-4888-8888-888888888888',
  groupOther: '99999999-9999-4999-8999-999999999999',
  enrollment: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  enrollmentOther: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  membership: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  membershipOther: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  assignment: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
  assignmentOther: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
  lessonAbsent: '12121212-1212-4212-8212-121212121212',
  lessonPresent: '13131313-1313-4313-8313-131313131313',
  lessonExcused: '14141414-1414-4414-8414-141414141414',
  lessonCancelled: '15151515-1515-4515-8515-151515151515',
  lessonOther: '16161616-1616-4616-8616-161616161616',
  attendanceAbsent: '17171717-1717-4717-8717-171717171717',
  attendancePresent: '18181818-1818-4818-8818-181818181818',
  attendanceExcused: '19191919-1919-4919-8919-191919191919',
  attendanceCancelled: '20202020-2020-4020-8020-202020202020',
  attendanceOther: '21212121-2121-4121-8121-212121212121',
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
  ('${IDS.guardianActive}', 'Active Guardian'),
  ('${IDS.guardianRevoked}', 'Revoked Guardian'),
  ('${IDS.studentLinked}', 'Linked Student'),
  ('${IDS.studentOther}', 'Other Student'),
  ('${IDS.trainer}', 'Trainer'),
  ('${IDS.admin}', 'Admin');

insert into public.user_roles (user_id, role, granted_by) values
  ('${IDS.guardianActive}', 'guardian', '${IDS.admin}'),
  ('${IDS.guardianRevoked}', 'guardian', '${IDS.admin}'),
  ('${IDS.studentLinked}', 'student', '${IDS.admin}'),
  ('${IDS.studentOther}', 'student', '${IDS.admin}'),
  ('${IDS.trainer}', 'trainer', '${IDS.admin}'),
  ('${IDS.admin}', 'admin', '${IDS.admin}');

insert into public.courses (id, slug, title, mode, published) values
  ('${IDS.course}', 'absence-excuse', 'Tech English', 'approval_required', true);

insert into public.enrollments (id, student_id, course_id, status) values
  ('${IDS.enrollment}', '${IDS.studentLinked}', '${IDS.course}', 'active'),
  ('${IDS.enrollmentOther}', '${IDS.studentOther}', '${IDS.course}', 'active');

insert into public.groups (id, course_id, code, level_name, planned_lessons, lesson_minutes, created_by) values
  ('${IDS.group}', '${IDS.course}', 'TE-A1', 'A1', 8, 60, '${IDS.admin}'),
  ('${IDS.groupOther}', '${IDS.course}', 'TE-A2', 'A2', 8, 60, '${IDS.admin}');

insert into public.group_memberships (id, group_id, enrollment_id, course_id, student_id, assigned_by) values
  ('${IDS.membership}', '${IDS.group}', '${IDS.enrollment}', '${IDS.course}', '${IDS.studentLinked}', '${IDS.admin}'),
  ('${IDS.membershipOther}', '${IDS.groupOther}', '${IDS.enrollmentOther}', '${IDS.course}', '${IDS.studentOther}', '${IDS.admin}');

insert into public.trainer_assignments (id, group_id, trainer_id, subject, assigned_by) values
  ('${IDS.assignment}', '${IDS.group}', '${IDS.trainer}', 'English', '${IDS.admin}'),
  ('${IDS.assignmentOther}', '${IDS.groupOther}', '${IDS.trainer}', 'English', '${IDS.admin}');

insert into public.lessons (id, group_id, trainer_assignment_id, starts_at, status) values
  ('${IDS.lessonAbsent}', '${IDS.group}', '${IDS.assignment}', '2026-12-07T16:00:00Z', 'ended'),
  ('${IDS.lessonPresent}', '${IDS.group}', '${IDS.assignment}', '2026-12-14T16:00:00Z', 'ended'),
  ('${IDS.lessonExcused}', '${IDS.group}', '${IDS.assignment}', '2026-12-21T16:00:00Z', 'ended'),
  ('${IDS.lessonCancelled}', '${IDS.group}', '${IDS.assignment}', '2026-12-28T16:00:00Z', 'cancelled'),
  ('${IDS.lessonOther}', '${IDS.groupOther}', '${IDS.assignmentOther}', '2026-12-07T16:00:00Z', 'ended');

insert into public.attendance_records
  (id, lesson_id, group_id, membership_id, student_id, status, submitted_by) values
  ('${IDS.attendanceAbsent}', '${IDS.lessonAbsent}', '${IDS.group}', '${IDS.membership}', '${IDS.studentLinked}', 'absent', '${IDS.trainer}'),
  ('${IDS.attendancePresent}', '${IDS.lessonPresent}', '${IDS.group}', '${IDS.membership}', '${IDS.studentLinked}', 'present', '${IDS.trainer}'),
  ('${IDS.attendanceExcused}', '${IDS.lessonExcused}', '${IDS.group}', '${IDS.membership}', '${IDS.studentLinked}', 'excused', '${IDS.trainer}'),
  ('${IDS.attendanceCancelled}', '${IDS.lessonCancelled}', '${IDS.group}', '${IDS.membership}', '${IDS.studentLinked}', 'absent', '${IDS.trainer}'),
  ('${IDS.attendanceOther}', '${IDS.lessonOther}', '${IDS.groupOther}', '${IDS.membershipOther}', '${IDS.studentOther}', 'absent', '${IDS.trainer}');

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

async function submit(db, userId, attendanceId, reason) {
  return asUser(db, userId, () =>
    db.query('select public.submit_absence_excuse($1, $2) as id', [attendanceId, reason]),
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
console.log('seeded one linked student with four sessions and a second family\n');

// 1. A real request for a real absence.
const created = await submit(db, IDS.guardianActive, IDS.attendanceAbsent, '   ظرف عائلي طارئ، تم إبلاغ المدرب   ');
const excuseId = created.rows[0].id;
check('the guardian stores a request for a recorded absence', typeof excuseId === 'string' && excuseId.length > 0, true);

const stored = await db.query('select * from public.absence_excuses');
check('exactly one row is stored', stored.rows.length, 1);
check('the student comes from the attendance record', stored.rows[0].student_id, IDS.studentLinked);
check('the caller is recorded as the guardian', stored.rows[0].guardian_id, IDS.guardianActive);
check('the status starts as submitted', stored.rows[0].status, 'submitted');
check('the reason is stored trimmed', stored.rows[0].reason, 'ظرف عائلي طارئ، تم إبلاغ المدرب');
check('nothing was reviewed yet', stored.rows[0].reviewed_at, null);

const audit = await db.query(`select action_key, subject_type from public.audit_events where subject_id = $1`, [excuseId]);
check('one audit event is written', audit.rows.length, 1);
check('the audit key names the action', audit.rows[0]?.action_key, 'guardian.excuse_submit');
check('the audit subject is the request', audit.rows[0]?.subject_type, 'absence_excuse');

// 2. The request changes no attendance row.
const attendance = await db.query('select status::text from public.attendance_records where id = $1', [IDS.attendanceAbsent]);
check('the absence stays an absence', attendance.rows[0].status, 'absent');

// 3. Every refusal.
const duplicate = await expectFailure(db, IDS.guardianActive, 'select public.submit_absence_excuse($1, $2)', [
  IDS.attendanceAbsent,
  'محاولة تانية لنفس الجلسة',
]);
check('a second live request for the same session is refused', duplicate.includes('excuse_already_submitted'), true);

const present = await expectFailure(db, IDS.guardianActive, 'select public.submit_absence_excuse($1, $2)', [
  IDS.attendancePresent,
  'الجلسة دي كان حاضر فيها',
]);
check('a session recorded as attended is refused', present.includes('not_absent'), true);

const excused = await expectFailure(db, IDS.guardianActive, 'select public.submit_absence_excuse($1, $2)', [
  IDS.attendanceExcused,
  'الجلسة دي معتذر بالفعل',
]);
check('a session already excused is refused', excused.includes('already_excused'), true);

const cancelled = await expectFailure(db, IDS.guardianActive, 'select public.submit_absence_excuse($1, $2)', [
  IDS.attendanceCancelled,
  'الجلسة دي كانت ملغاة',
]);
check('a cancelled session is refused', cancelled.includes('lesson_cancelled'), true);

const otherFamily = await expectFailure(db, IDS.guardianActive, 'select public.submit_absence_excuse($1, $2)', [
  IDS.attendanceOther,
  'محاولة على طالب تاني',
]);
check('another family’s session is refused', otherFamily.includes('not_linked'), true);

const missing = await expectFailure(db, IDS.guardianActive, 'select public.submit_absence_excuse($1, $2)', [
  '00000000-0000-4000-8000-000000000000',
  'جلسة مش موجودة أصلاً',
]);
check('a session that does not exist is refused', missing.includes('attendance_not_found'), true);

const revoked = await expectFailure(db, IDS.guardianRevoked, 'select public.submit_absence_excuse($1, $2)', [
  IDS.attendanceAbsent,
  'ولي أمر رابطه ملغي',
]);
check('a guardian whose link was revoked is refused', revoked.includes('not_linked'), true);

const short = await expectFailure(db, IDS.guardianActive, 'select public.submit_absence_excuse($1, $2)', [
  IDS.attendancePresent,
  'قصير',
]);
check('a reason under the minimum is refused', short.includes('reason_length'), true);

const student = await expectFailure(db, IDS.studentLinked, 'select public.submit_absence_excuse($1, $2)', [
  IDS.attendanceOther,
  'طالب بيحاول يقدم عذر',
]);
check('a student cannot submit an excuse', student.includes('not_authorized'), true);

const trainer = await expectFailure(db, IDS.trainer, 'select public.submit_absence_excuse($1, $2)', [
  IDS.attendanceOther,
  'مدرب بيحاول يقدم عذر',
]);
check('a trainer cannot submit a guardian excuse', trainer.includes('not_authorized'), true);

// 4. A rejected request may be replaced; only a live one blocks.
await db.exec(`update public.absence_excuses set status = 'rejected', reviewed_at = now(), reviewed_by = '${IDS.admin}' where id = '${excuseId}'`);
const replacement = await submit(db, IDS.guardianActive, IDS.attendanceAbsent, 'الطلب التاني بعد الرفض، مع توضيح السبب');
check('a rejected request can be replaced', typeof replacement.rows[0].id === 'string', true);
const liveCount = await db.query(`select count(*)::int as n from public.absence_excuses where attendance_id = $1 and status in ('submitted','approved')`, [IDS.attendanceAbsent]);
check('only one live request exists for the session', Number(liveCount.rows[0].n), 1);

// 5. No direct path, and no reviewer note in the projection.
const directRead = await expectFailure(
  db,
  IDS.guardianActive,
  'select count(*)::int as n from public.absence_excuses',
);
check('the guardian has no direct read on the table', /permission denied/i.test(directRead), true);
const directInsert = await expectFailure(
  db,
  IDS.guardianActive,
  `insert into public.absence_excuses (attendance_id, student_id, guardian_id, reason) values ($1,$2,$3,$4)`,
  [IDS.attendancePresent, IDS.studentLinked, IDS.guardianActive, 'محاولة كتابة مباشرة في الجدول'],
);
check('the guardian cannot insert into the table', /permission denied/i.test(directInsert), true);

const columns = await db.query(`
  select parameter_name from information_schema.parameters
   where specific_name like 'guardian_absence_excuses%' order by ordinal_position`);
const names = columns.rows.map((row) => row.parameter_name);
check('the guardian read declares no review note', names.includes('review_note'), false);

// 6. The guardian's own read.
const own = await asUser(db, IDS.guardianActive, () =>
  db.query(`select * from public.guardian_absence_excuses('${IDS.studentLinked}')`),
);
check('the guardian reads their own requests for the linked student', own.rows.length, 2);
check(
  'the newest request comes first and is under review',
  `${own.rows[0].status}:${own.rows[1].status}`,
  'submitted:rejected',
);
const ownForOther = await expectFailure(
  db,
  IDS.guardianActive,
  `select * from public.guardian_absence_excuses('${IDS.studentOther}')`,
);
check('the guardian cannot read another family’s requests', ownForOther.includes('not_linked'), true);

// Revoking the link mid-session stops submission and reading at once.
await db.exec(`update public.guardian_links set revoked_at = now() where guardian_id = '${IDS.guardianActive}'`);
const afterRevoke = await expectFailure(db, IDS.guardianActive, 'select public.submit_absence_excuse($1, $2)', [
  IDS.attendanceAbsent,
  'محاولة بعد إلغاء الرابط',
]);
check('revoking the link stops submission at once', afterRevoke.includes('not_linked'), true);
const readAfterRevoke = await expectFailure(
  db,
  IDS.guardianActive,
  `select * from public.guardian_absence_excuses('${IDS.studentLinked}')`,
);
check('revoking the link stops the guardian read at once', readAfterRevoke.includes('not_linked'), true);

// 7. Execute grants: authenticated only.
const grants = await db.query(`
  select
    has_function_privilege('authenticated', 'public.submit_absence_excuse(uuid,text)', 'execute') as submit_authenticated,
    has_function_privilege('anon', 'public.submit_absence_excuse(uuid,text)', 'execute') as submit_anon,
    has_function_privilege('authenticated', 'public.guardian_absence_excuses(uuid)', 'execute') as read_authenticated,
    has_function_privilege('anon', 'public.guardian_absence_excuses(uuid)', 'execute') as read_anon`);
check('authenticated may submit', grants.rows[0].submit_authenticated, true);
check('anon may not submit', grants.rows[0].submit_anon, false);
check('authenticated may read their requests', grants.rows[0].read_authenticated, true);
check('anon may not read requests', grants.rows[0].read_anon, false);

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} cases PASSED`);
if (failed.length > 0) process.exit(1);
