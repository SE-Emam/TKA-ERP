// Certificate numbering and the evaluation scale, on the repository's real
// migrations.
//
// Owner-approved 2026-12-24, relayed by Rodaina: the evaluation total is 100
// with a fixed split, numbering is atomic and gapless from the last number that
// exists in the data, one issuance per student per level, and a re-issue is
// documented instead of silently replacing the original.
//
// The test runs every migration in order against an in-process PostgreSQL
// (PGlite), seeds synthetic rows, and calls the database the way the application
// does. It proves the properties the spec names, not the implementation:
//
//   * the series seeds from the highest number present in the data;
//   * consecutive issues take consecutive numbers, and a refused issue consumes
//     none, so a refusal cannot open a gap;
//   * a second issue for the same student, course and level is refused while a
//     different level is allowed;
//   * a re-issue keeps the original row and number, takes a new number, and
//     writes the old number, the new number and the reason to audit_events;
//   * a certificate cannot exist for an assessment whose component scores are
//     incomplete or were not recorded against an approved scale;
//   * a scale whose weights do not add up to 100 cannot be stored;
//   * the printed name must be English;
//   * the trainer series is seeded and reserved, and no client can allocate.
//
// Run with: node tests/rls/certificate-series.test.mjs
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
  admin: '22222222-2222-4222-8222-222222222222',
  trainer: '33333333-3333-4333-8333-333333333333',
  studentA: '11111111-1111-4111-8111-111111111111',
  studentB: '11111111-1111-4111-8111-222222222222',
  studentC: '11111111-1111-4111-8111-333333333333',
  studentD: '11111111-1111-4111-8111-444444444444',
  course: '44444444-4444-4444-8444-444444444444',
  groupOne: '66666666-6666-4666-8666-666666666666',
  groupTwo: '66666666-6666-4666-8666-777777777777',
  assignmentOne: '88888888-8888-4888-8888-888888888888',
  assignmentTwo: '88888888-8888-4888-8888-999999999999',
};

const A = {
  enrollment1: '55555555-5555-4555-8555-111111111111',
  membership1: '77777777-7777-4777-8777-111111111111',
  assessment1: '99999999-9999-4999-8999-111111111111',
  enrollment2: '55555555-5555-4555-8555-222222222222',
  membership2: '77777777-7777-4777-8777-222222222222',
  assessment2: '99999999-9999-4999-8999-222222222222',
};
const B = {
  enrollment: '55555555-5555-4555-8555-333333333333',
  membership: '77777777-7777-4777-8777-333333333333',
  assessment: '99999999-9999-4999-8999-333333333333',
};
const C = {
  enrollment: '55555555-5555-4555-8555-444444444444',
  membership: '77777777-7777-4777-8777-444444444444',
  assessment: '99999999-9999-4999-8999-444444444444',
};
const D = {
  enrollment: '55555555-5555-4555-8555-555555555555',
  membership: '77777777-7777-4777-8777-555555555555',
  assessment: '99999999-9999-4999-8999-555555555555',
};

// Complete under the approved scale (commitment 20, behaviour 15, tasks 25,
// exam 15, project 25). A scores 88, B scores 80, C scores 90.
const SCORES_88 = `'{"commitment":20,"behaviour":15,"tasks":25,"exam":15,"project":13}'::jsonb`;
const SCORES_80 = `'{"commitment":20,"behaviour":15,"tasks":25,"exam":15,"project":5}'::jsonb`;
const SCORES_90 = `'{"commitment":20,"behaviour":15,"tasks":25,"exam":15,"project":15}'::jsonb`;
const SCORES_95 = `'{"commitment":20,"behaviour":15,"tasks":25,"exam":15,"project":20}'::jsonb`;

const SEED = `
insert into auth.users (id, email) values
  ('${IDS.admin}', 'admin@tka.test'),
  ('${IDS.trainer}', 'trainer@tka.test'),
  ('${IDS.studentA}', 'a@tka.test'),
  ('${IDS.studentB}', 'b@tka.test'),
  ('${IDS.studentC}', 'c@tka.test'),
  ('${IDS.studentD}', 'd@tka.test');

insert into public.profiles (id, display_name) values
  ('${IDS.admin}', 'Admin'),
  ('${IDS.trainer}', 'Trainer'),
  ('${IDS.studentA}', 'Synthetic Student A'),
  ('${IDS.studentB}', 'Synthetic Student B'),
  ('${IDS.studentC}', 'Synthetic Student C'),
  ('${IDS.studentD}', 'Synthetic Student D');

insert into public.user_roles (user_id, role, granted_by) values
  ('${IDS.admin}', 'admin', '${IDS.admin}'),
  ('${IDS.trainer}', 'trainer', '${IDS.admin}'),
  ('${IDS.studentA}', 'student', '${IDS.admin}'),
  ('${IDS.studentB}', 'student', '${IDS.admin}'),
  ('${IDS.studentC}', 'student', '${IDS.admin}'),
  ('${IDS.studentD}', 'student', '${IDS.admin}');

insert into public.courses (id, slug, title, mode, published)
  values ('${IDS.course}', 'series-course', 'Synthetic Robotics', 'approval_required', true);

insert into public.enrollments (id, student_id, course_id, status, started_at, ended_at) values
  -- Level 1 is finished, so the same student may hold the Level 2 enrollment.
  ('${A.enrollment1}', '${IDS.studentA}', '${IDS.course}', 'completed', now() - interval '200 days', now() - interval '10 days'),
  ('${A.enrollment2}', '${IDS.studentA}', '${IDS.course}', 'active', now() - interval '10 days', null),
  ('${B.enrollment}', '${IDS.studentB}', '${IDS.course}', 'active', now() - interval '30 days', null),
  ('${C.enrollment}', '${IDS.studentC}', '${IDS.course}', 'active', now() - interval '30 days', null),
  ('${D.enrollment}', '${IDS.studentD}', '${IDS.course}', 'active', now() - interval '30 days', null);

insert into public.groups (id, course_id, code, level_name, planned_lessons, lesson_minutes, created_by) values
  ('${IDS.groupOne}', '${IDS.course}', 'SYN-L1', 'Level 1', 8, 60, '${IDS.admin}'),
  ('${IDS.groupTwo}', '${IDS.course}', 'SYN-L2', 'Level 2', 8, 60, '${IDS.admin}');

insert into public.trainer_assignments (id, group_id, trainer_id, subject, assigned_by) values
  ('${IDS.assignmentOne}', '${IDS.groupOne}', '${IDS.trainer}', 'Robotics', '${IDS.admin}'),
  ('${IDS.assignmentTwo}', '${IDS.groupTwo}', '${IDS.trainer}', 'Robotics', '${IDS.admin}');

-- Student A finished Level 1, then moved to Level 2 (the first membership is
-- closed, which is how a level change is recorded).
insert into public.group_memberships (id, group_id, enrollment_id, course_id, student_id, assigned_by, started_at, ended_at) values
  ('${A.membership1}', '${IDS.groupOne}', '${A.enrollment1}', '${IDS.course}', '${IDS.studentA}', '${IDS.admin}', now() - interval '200 days', now() - interval '10 days'),
  ('${A.membership2}', '${IDS.groupTwo}', '${A.enrollment2}', '${IDS.course}', '${IDS.studentA}', '${IDS.admin}', now() - interval '10 days', null),
  ('${B.membership}', '${IDS.groupOne}', '${B.enrollment}', '${IDS.course}', '${IDS.studentB}', '${IDS.admin}', now() - interval '30 days', null),
  ('${C.membership}', '${IDS.groupOne}', '${C.enrollment}', '${IDS.course}', '${IDS.studentC}', '${IDS.admin}', now() - interval '30 days', null),
  ('${D.membership}', '${IDS.groupOne}', '${D.enrollment}', '${IDS.course}', '${IDS.studentD}', '${IDS.admin}', now() - interval '30 days', null);

insert into public.assessments
  (id, enrollment_id, trainer_id, score, component_scores, is_final, components_version,
   approved_at, approved_by, student_id, course_id, group_id, membership_id, trainer_assignment_id)
values
  ('${A.assessment1}', '${A.enrollment1}', '${IDS.trainer}', 88, ${SCORES_88}, true, 'v2',
   now(), '${IDS.admin}', '${IDS.studentA}', '${IDS.course}', '${IDS.groupOne}', '${A.membership1}', '${IDS.assignmentOne}'),
  ('${A.assessment2}', '${A.enrollment2}', '${IDS.trainer}', 90, ${SCORES_90}, true, 'v2',
   now(), '${IDS.admin}', '${IDS.studentA}', '${IDS.course}', '${IDS.groupTwo}', '${A.membership2}', '${IDS.assignmentTwo}'),
  ('${B.assessment}', '${B.enrollment}', '${IDS.trainer}', 80, ${SCORES_80}, true, 'v2',
   now(), '${IDS.admin}', '${IDS.studentB}', '${IDS.course}', '${IDS.groupOne}', '${B.membership}', '${IDS.assignmentOne}'),
  -- Recorded against a version that is not an approved scale: the assessment
  -- itself is allowed (it is history), but no certificate may come from it.
  ('${C.assessment}', '${C.enrollment}', '${IDS.trainer}', 90, ${SCORES_90}, true, 'demo-v1',
   now(), '${IDS.admin}', '${IDS.studentC}', '${IDS.course}', '${IDS.groupOne}', '${C.membership}', '${IDS.assignmentOne}'),
  ('${D.assessment}', '${D.enrollment}', '${IDS.trainer}', 95, ${SCORES_95}, true, 'v2',
   now(), '${IDS.admin}', '${IDS.studentD}', '${IDS.course}', '${IDS.groupOne}', '${D.membership}', '${IDS.assignmentOne}');

-- The printed paper the series must continue from: the last serial in use.
insert into public.legacy_certificates (serial, printed_name, course_name, issued_month) values
  ('400102', 'Synthetic Legacy One', 'MIT Scratch', '2021-05-01'),
  ('400225', 'Synthetic Legacy Last', 'MIT Scratch', '2024-11-01');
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
console.log('seeded synthetic rows\n');

async function asAdmin(sql, params) {
  await db.exec(`select set_config('request.jwt.claims', '{"sub":"${IDS.admin}"}', false)`);
  return db.query(sql, params);
}

async function asAdminExpectingFailure(sql, params) {
  await db.exec(`select set_config('request.jwt.claims', '{"sub":"${IDS.admin}"}', false)`);
  try {
    await db.query(sql, params);
    return null;
  } catch (error) {
    return String(error.message);
  }
}

async function issue(assessmentId, printedName) {
  const { rows } = await asAdmin(
    'select * from public.issue_certificate($1, $2)',
    [assessmentId, printedName],
  );
  return rows[0];
}

async function certificateCandidates() {
  const { rows } = await asAdmin('select * from public.certificate_candidates()');
  return rows;
}

// 1. The series seeds from the data, not from a quoted figure.
{
  const { rows } = await db.query(
    "select series, last_number from public.certificate_series order by series",
  );
  const student = rows.find((r) => r.series === 'student');
  const trainer = rows.find((r) => r.series === 'trainer');
  check('the student series seeds from the highest serial in the data',
    student?.last_number === 400225, `last_number ${student?.last_number}`);
  check('the trainer series is separate and continues after the four certificates issued outside the database',
    trainer?.last_number === 500004, `last_number ${trainer?.last_number}`);
}

// 2. The approved scale is the only active one, and it adds up to 100.
{
  const { rows } = await asAdmin('select * from public.evaluation_scale()');
  const weights = rows.map((r) => Number(r.weight));
  const total = weights.reduce((sum, w) => sum + w, 0);
  check('the active scale has the five approved components',
    rows.length === 5 && rows.every((r) => r.scale_version === 'v2'),
    rows.map((r) => `${r.component_key}:${r.weight}`).join(', '));
  check('the active scale adds up to 100', total === 100, `total ${total}`);
  check('the approved split is commitment 20, behaviour 15, tasks 25, exam 15, project 25',
    rows.map((r) => `${r.component_key}=${Number(r.weight)}`).join(' ') ===
      'commitment=20 behaviour=15 tasks=25 exam=15 project=25');
}

// 3. The first issue takes the number after the last one in use.
let firstNumber;
{
  const row = await issue(A.assessment1, 'Synthetic Student A');
  firstNumber = row.certificate_number;
  check('the first issue continues the series from the data', firstNumber === '400226', firstNumber);

  const candidates = await certificateCandidates();
  const assessmentRows = candidates.filter((candidate) => candidate.assessment_id === A.assessment1);
  check('an issued assessment has exactly one candidate-list row',
    assessmentRows.length === 1, `rows ${assessmentRows.length}`);
  check('the issued candidate row carries its current certificate',
    assessmentRows[0]?.certificate_status === 'issued' &&
      assessmentRows[0]?.certificate_number === firstNumber,
    `${assessmentRows[0]?.certificate_status}/${assessmentRows[0]?.certificate_number}`);
}

// 4. The next issue takes the next number: consecutive, no duplicates.
{
  const row = await issue(A.assessment2, 'Synthetic Student A');
  check('the next issue takes the next number', row.certificate_number === '400227', row.certificate_number);
}

// 5. One issuance per student per level.
{
  const error = await asAdminExpectingFailure(
    'select * from public.issue_certificate($1, $2)', [A.assessment1, 'Synthetic Student A']);
  check('a second certificate for the same student, course and level is refused',
    Boolean(error) && /already issued/.test(error), error ?? 'no error');
}

// 6. An assessment recorded against no approved scale cannot produce one, and
//    the refusal consumes no number.
{
  const error = await asAdminExpectingFailure(
    'select * from public.issue_certificate($1, $2)', [C.assessment, 'Synthetic Student C']);
  check('an assessment outside an approved scale cannot be certified',
    Boolean(error) && /approved evaluation scale/.test(error), error ?? 'no error');

  const row = await issue(B.assessment, 'Synthetic Student B');
  check('a refused issue leaves no gap in the series', row.certificate_number === '400228', row.certificate_number);
}

// 7. A re-issue keeps the original, takes a new number and records both.
{
  const candidatesBeforeReissue = await certificateCandidates();
  const { rows: before } = await db.query(
    "select id from public.certificates where certificate_number = '400226'");
  const originalId = before[0].id;

  const { rows } = await asAdmin(
    'select * from public.reissue_certificate($1, $2, $3)',
    [originalId, 'Printed name corrected', 'Synthetic Student A.'],
  );
  const replacement = rows[0];
  check('a re-issue takes the next number in the series',
    replacement.certificate_number === '400229', replacement.certificate_number);
  check('a re-issue names the number it replaced',
    replacement.superseded_number === '400226', replacement.superseded_number);

  const candidatesAfterReissue = await certificateCandidates();
  const assessmentRows = candidatesAfterReissue.filter((candidate) => candidate.assessment_id === A.assessment1);
  check('a re-issued assessment still has exactly one candidate-list row',
    assessmentRows.length === 1, `rows ${assessmentRows.length}`);
  check('the candidate row carries the replacement certificate',
    assessmentRows[0]?.certificate_status === 'issued' &&
      assessmentRows[0]?.certificate_number === replacement.certificate_number,
    `${assessmentRows[0]?.certificate_status}/${assessmentRows[0]?.certificate_number}`);
  check('the superseded certificate number is absent from the candidate list',
    candidatesAfterReissue.every((candidate) => candidate.certificate_number !== '400226'));
  check('re-issuing does not change the candidate-list length',
    candidatesAfterReissue.length === candidatesBeforeReissue.length,
    `${candidatesBeforeReissue.length} before, ${candidatesAfterReissue.length} after`);

  const { rows: original } = await db.query(
    "select status, certificate_number, superseded_at from public.certificates where id = $1",
    [originalId],
  );
  check('the original keeps its number and is marked superseded',
    original[0].certificate_number === '400226' &&
      original[0].status === 'superseded' &&
      original[0].superseded_at !== null,
    `${original[0].certificate_number} ${original[0].status}`);

  const { rows: audit } = await db.query(
    "select metadata from public.audit_events where action_key = 'certificates.reissue' order by occurred_at desc limit 1",
  );
  const meta = audit[0]?.metadata ?? {};
  check('the re-issue is written to the audit log with both numbers and the reason',
    meta.replaces_number === '400226' && meta.new_number === '400229' &&
      meta.reason === 'Printed name corrected',
    JSON.stringify(meta));

  const error = await asAdminExpectingFailure(
    'select * from public.reissue_certificate($1, $2)', [originalId, 'again']);
  check('a certificate that was already replaced cannot be replaced again',
    Boolean(error) && /already superseded/.test(error), error ?? 'no error');
}

// 8. A re-issue needs a reason.
{
  const { rows } = await db.query(
    "select id from public.certificates where certificate_number = '400228'");
  const error = await asAdminExpectingFailure(
    'select * from public.reissue_certificate($1, $2)', [rows[0].id, '   ']);
  check('a re-issue without a reason is refused',
    Boolean(error) && /needs a reason/.test(error), error ?? 'no error');
}

// 9. A scale whose weights do not add up to 100 cannot be stored.
{
  let error = null;
  await db.exec(`select set_config('request.jwt.claims', '{"sub":"${IDS.admin}"}', false)`);
  try {
    await db.exec(`insert into public.evaluation_scales (version, total, is_active) values ('v9', 100, false);
     insert into public.evaluation_components (scale_version, component_key, weight, label_en, label_ar)
       values ('v9', 'commitment', 60, 'Commitment', 'الالتزام'),
              ('v9', 'exam', 20, 'Exam', 'الاختبار');`);
  } catch (e) {
    error = String(e.message);
  }
  check('a scale whose weights do not add up to 100 is refused',
    Boolean(error) && /add up to/.test(error), error ?? 'no error');

  const { rows } = await db.query("select 1 from public.evaluation_scales where version = 'v9'");
  check('the refused scale was not stored', rows.length === 0);

  const error2 = await asAdminExpectingFailure(
    "update public.evaluation_components set weight = 30 where scale_version = 'v2' and component_key = 'project'");
  check('changing one weight so the scale no longer adds to 100 is refused',
    Boolean(error2) && /add up to/.test(error2), error2 ?? 'no error');
}

// 10. A final assessment with incomplete components cannot be recorded.
{
  const error = await asAdminExpectingFailure(`
    insert into public.assessments
      (id, enrollment_id, trainer_id, score, component_scores, is_final, components_version,
       approved_at, approved_by, student_id, course_id, group_id, membership_id, trainer_assignment_id)
    values
      ('99999999-9999-4999-8999-555555555555', '${B.enrollment}', '${IDS.trainer}', 60,
       '{"commitment":20,"behaviour":15,"tasks":25}'::jsonb, true, 'v2',
       now(), '${IDS.admin}', '${IDS.studentB}', '${IDS.course}', '${IDS.groupOne}', '${B.membership}', '${IDS.assignmentOne}')`);
  check('a final assessment missing a component is refused',
    Boolean(error) && /has no score/.test(error), error ?? 'no error');
}

// 11. The printed name is English, and a refused name costs no number.
{
  const error = await asAdminExpectingFailure(
    'select * from public.issue_certificate($1, $2)', [D.assessment, 'أحمد محمد']);
  check('an Arabic name cannot be stored as the printed name',
    Boolean(error) && /printed_name_english/.test(error), error ?? 'no error');

  const row = await issue(D.assessment, 'Synthetic Student D');
  check('a refused name leaves no gap in the series',
    row.certificate_number === '400230', row.certificate_number);
}

// 12. No client can allocate a number directly.
{
  await db.exec('reset role');
  await db.exec('set role authenticated');
  let error = null;
  try {
    await db.query("select private.allocate_certificate_number('student')");
  } catch (e) {
    error = String(e.message);
  }
  await db.exec('reset role');
  check('a client cannot allocate a number outside an issuance',
    Boolean(error) && /permission denied/.test(error), error ?? 'no error');
}

// 13. The certificate carries what the printed page needs.
{
  const { rows } = await asAdmin(
    "select * from public.certificate_for_print('400229')");
  const row = rows[0];
  check('the print fields come from the database',
    row && row.printed_name === 'Synthetic Student A.' && row.level_name === 'Level 1' &&
      row.course_title === 'Synthetic Robotics' && Number(row.score) === 88,
    JSON.stringify(row));
}

// 14. The candidate list is scoped and honest about what is ready.
{
  const { rows } = await asAdmin('select * from public.certificate_candidates()');
  const numbers = rows.map((r) => r.certificate_number).filter(Boolean).sort();
  check('the candidate list excludes assessments outside an approved scale',
    rows.every((r) => r.student_name !== 'Synthetic Student C'),
    rows.map((r) => `${r.student_name}/${r.level_name}`).join(', '));
  check('the candidate list shows the certificates already issued',
    numbers.includes('400227') && numbers.includes('400228'),
    numbers.join(', '));
}

const failures = results.filter((r) => !r.pass);
console.log(`\n${results.length - failures.length}/${results.length} cases PASSED`);
if (failures.length > 0) process.exit(1);
