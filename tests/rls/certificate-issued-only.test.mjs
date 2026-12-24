// Local database test: only certificates that were actually issued answer the
// public lookup.
//
// Phase 0 audit 2026-12-17, decision 11 (owner approved at 18:06 Cairo:
// "شهادات الإصدار الفاشل ما تتحققش"). The test runs the repository's real
// migrations, in order, against an in-process PostgreSQL (PGlite), seeds
// synthetic rows for every state, and calls the database functions as the
// service_role the edge function uses. No real certificate record is touched.
//
// What counts as issued comes from the writer, not from an assumption:
// public.issue_certificate inserts issued_at = now() and leaves external_status
// at its default 'pending', so a normally issued certificate is pending or
// later sent/confirmed, always with a date. A row with no date was never
// issued, and a row marked failed must not answer even though it carries a
// date.
//
// Run with: node tests/rls/certificate-issued-only.test.mjs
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

// One student per state: the certificates table allows one certificate per
// (student, course), and a certificate's assessment must belong to the same
// enrollment, so separate students keep the fixture honest and small.
const IDS = {
  studentConfirmed: '11111111-1111-4111-8111-111111111111',
  studentPending: '11111111-1111-4111-8111-222222222222',
  studentFailed: '11111111-1111-4111-8111-333333333333',
  studentUndated: '11111111-1111-4111-8111-444444444444',
  admin: '22222222-2222-4222-8222-222222222222',
  trainer: '33333333-3333-4333-8333-333333333333',
  course: '44444444-4444-4444-8444-444444444444',
  group: '66666666-6666-4666-8666-666666666666',
  assignment: '88888888-8888-4888-8888-888888888888',
  certConfirmed: 'aaaaaaaa-aaaa-4aaa-8aaa-111111111111',
  certPending: 'aaaaaaaa-aaaa-4aaa-8aaa-222222222222',
  certFailed: 'aaaaaaaa-aaaa-4aaa-8aaa-333333333333',
  certUndated: 'aaaaaaaa-aaaa-4aaa-8aaa-444444444444',
};

const HMAC_HEX = 'ab'.repeat(32);

function studentIds(key) {
  return {
    enrollment: `55555555-5555-4555-8555-${key}`,
    membership: `77777777-7777-4777-8777-${key}`,
    assessment: `99999999-9999-4999-8999-${key}`,
  };
}
const A = studentIds('111111111111');
const B = studentIds('222222222222');
const C = studentIds('333333333333');
const D = studentIds('444444444444');

const SEED = `
insert into auth.users (id, email) values
  ('${IDS.studentConfirmed}', 'confirmed@tka.test'),
  ('${IDS.studentPending}', 'pending@tka.test'),
  ('${IDS.studentFailed}', 'failed@tka.test'),
  ('${IDS.studentUndated}', 'undated@tka.test'),
  ('${IDS.admin}', 'admin@tka.test'),
  ('${IDS.trainer}', 'trainer@tka.test');

insert into public.profiles (id, display_name) values
  ('${IDS.studentConfirmed}', 'Synthetic Confirmed'),
  ('${IDS.studentPending}', 'Synthetic Pending'),
  ('${IDS.studentFailed}', 'Synthetic Failed'),
  ('${IDS.studentUndated}', 'Synthetic Undated'),
  ('${IDS.admin}', 'Admin'),
  ('${IDS.trainer}', 'Trainer');

insert into public.user_roles (user_id, role, granted_by) values
  ('${IDS.studentConfirmed}', 'student', '${IDS.admin}'),
  ('${IDS.studentPending}', 'student', '${IDS.admin}'),
  ('${IDS.studentFailed}', 'student', '${IDS.admin}'),
  ('${IDS.studentUndated}', 'student', '${IDS.admin}'),
  ('${IDS.admin}', 'admin', '${IDS.admin}'),
  ('${IDS.trainer}', 'trainer', '${IDS.admin}');

insert into public.courses (id, slug, title, mode, published)
  values ('${IDS.course}', 'issued-only-course', 'Synthetic Course', 'approval_required', true);

insert into public.enrollments (id, student_id, course_id, status) values
  ('${A.enrollment}', '${IDS.studentConfirmed}', '${IDS.course}', 'active'),
  ('${B.enrollment}', '${IDS.studentPending}', '${IDS.course}', 'active'),
  ('${C.enrollment}', '${IDS.studentFailed}', '${IDS.course}', 'active'),
  ('${D.enrollment}', '${IDS.studentUndated}', '${IDS.course}', 'active');

insert into public.groups (id, course_id, code, level_name, planned_lessons, lesson_minutes, created_by)
  values ('${IDS.group}', '${IDS.course}', 'SYN-G1', 'Level 1', 8, 60, '${IDS.admin}');

insert into public.group_memberships (id, group_id, enrollment_id, course_id, student_id, assigned_by) values
  ('${A.membership}', '${IDS.group}', '${A.enrollment}', '${IDS.course}', '${IDS.studentConfirmed}', '${IDS.admin}'),
  ('${B.membership}', '${IDS.group}', '${B.enrollment}', '${IDS.course}', '${IDS.studentPending}', '${IDS.admin}'),
  ('${C.membership}', '${IDS.group}', '${C.enrollment}', '${IDS.course}', '${IDS.studentFailed}', '${IDS.admin}'),
  ('${D.membership}', '${IDS.group}', '${D.enrollment}', '${IDS.course}', '${IDS.studentUndated}', '${IDS.admin}');

insert into public.trainer_assignments (id, group_id, trainer_id, subject, assigned_by)
  values ('${IDS.assignment}', '${IDS.group}', '${IDS.trainer}', 'Robotics', '${IDS.admin}');

-- Each assessment carries the v1 component scores that add up to its 80: since
-- 2026-12-24 a certificate cannot exist for an assessment with no components
-- (migration 20261256000000), so the fixture states them instead of leaving the
-- object empty.
insert into public.assessments
  (id, enrollment_id, trainer_id, score, component_scores, components_version, is_final, approved_at, approved_by,
   student_id, course_id, group_id, membership_id, trainer_assignment_id)
values
  ('${A.assessment}', '${A.enrollment}', '${IDS.trainer}', 80,
   '{"attendance":20,"practical":30,"exam":30}'::jsonb, 'v1', true, now(), '${IDS.admin}',
   '${IDS.studentConfirmed}', '${IDS.course}', '${IDS.group}', '${A.membership}', '${IDS.assignment}'),
  ('${B.assessment}', '${B.enrollment}', '${IDS.trainer}', 80,
   '{"attendance":20,"practical":30,"exam":30}'::jsonb, 'v1', true, now(), '${IDS.admin}',
   '${IDS.studentPending}', '${IDS.course}', '${IDS.group}', '${B.membership}', '${IDS.assignment}'),
  ('${C.assessment}', '${C.enrollment}', '${IDS.trainer}', 80,
   '{"attendance":20,"practical":30,"exam":30}'::jsonb, 'v1', true, now(), '${IDS.admin}',
   '${IDS.studentFailed}', '${IDS.course}', '${IDS.group}', '${C.membership}', '${IDS.assignment}'),
  ('${D.assessment}', '${D.enrollment}', '${IDS.trainer}', 80,
   '{"attendance":20,"practical":30,"exam":30}'::jsonb, 'v1', true, now(), '${IDS.admin}',
   '${IDS.studentUndated}', '${IDS.course}', '${IDS.group}', '${D.membership}', '${IDS.assignment}');

-- Four modern rows: confirmed, pending (the state issue_certificate actually
-- writes), failed, and one with no issue date at all.
insert into public.certificates
  (id, student_id, enrollment_id, qualifying_assessment_id, course_id, certificate_number,
   issued_at, external_status, idempotency_key, issued_by, qualifying_assessment_score)
values
  ('${IDS.certConfirmed}', '${IDS.studentConfirmed}', '${A.enrollment}', '${A.assessment}', '${IDS.course}',
   '400213', '2026-05-01T00:00:00Z', 'confirmed', 'synthetic-confirmed', '${IDS.admin}', 80),
  ('${IDS.certPending}', '${IDS.studentPending}', '${B.enrollment}', '${B.assessment}', '${IDS.course}',
   '400252', '2026-05-02T00:00:00Z', 'pending', 'synthetic-pending', '${IDS.admin}', 80),
  ('${IDS.certFailed}', '${IDS.studentFailed}', '${C.enrollment}', '${C.assessment}', '${IDS.course}',
   '400250', '2026-05-03T00:00:00Z', 'failed', 'synthetic-failed', '${IDS.admin}', 80),
  ('${IDS.certUndated}', '${IDS.studentUndated}', '${D.enrollment}', '${D.assessment}', '${IDS.course}',
   '400251', null, 'pending', 'synthetic-undated', '${IDS.admin}', 80);

-- The national-ID path needs the HMAC row the edge function would write.
insert into public.student_private_data
  (student_id, national_id_ciphertext, national_id_lookup_hmac, date_of_birth)
values
  ('${IDS.studentConfirmed}', '\\x00'::bytea, '\\x${HMAC_HEX}'::bytea, '2010-01-01');

-- One printed legacy certificate. The legacy table has no lifecycle column: a
-- void serial is represented today by having no row, which the last case below
-- covers as a not-found answer, not as a cancellation state.
insert into public.legacy_certificates (serial, printed_name, course_name, issued_month, document_url)
values ('400102', 'Synthetic Legacy', 'MIT Scratch', '2021-05-01', null);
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

await db.exec('update public.certificate_lookup_config set enabled = true, enabled_at = now() where id;');
try {
  await db.exec(SEED);
} catch (error) {
  console.error(`FAIL seeding the fixture: ${error.message}`);
  process.exit(1);
}
console.log('seeded synthetic rows for every state\n');

async function lookupBySerial(serial) {
  await db.exec('reset role');
  await db.exec('set role service_role');
  try {
    const { rows } = await db.query(`select * from public.certificate_lookup_by_serial('${serial}')`);
    await db.exec('reset role');
    return { ok: true, rows };
  } catch (error) {
    await db.exec('reset role');
    return { ok: false, error: String(error.message) };
  }
}

async function lookupByNationalId() {
  await db.exec('reset role');
  await db.exec('set role service_role');
  try {
    const { rows } = await db.query(`select * from public.certificate_lookup_by_national_id('${HMAC_HEX}')`);
    await db.exec('reset role');
    return { ok: true, rows };
  } catch (error) {
    await db.exec('reset role');
    return { ok: false, error: String(error.message) };
  }
}

// 1. A confirmed certificate verifies.
const confirmed = await lookupBySerial('400213');
check('a confirmed certificate verifies',
  confirmed.ok && confirmed.rows.length === 1 && confirmed.rows[0].certificate_number === '400213',
  confirmed.ok ? `${confirmed.rows.length} row(s)` : confirmed.error);

// 2. The state issue_certificate actually writes (pending, with a date) still
//    verifies. This is the case a careless filter would break.
const pending = await lookupBySerial('400252');
check('a pending certificate with an issue date still verifies',
  pending.ok && pending.rows.length === 1 && pending.rows[0].certificate_number === '400252',
  pending.ok ? `${pending.rows.length} row(s)` : pending.error);

// 3. A failed issuance does not verify, even though it carries a date.
const failed = await lookupBySerial('400250');
check('a certificate whose issuance failed does not verify',
  failed.ok && failed.rows.length === 0,
  failed.ok ? `${failed.rows.length} row(s)` : failed.error);

// 4. A row with no issue date does not verify.
const undated = await lookupBySerial('400251');
check('a certificate with no issue date does not verify',
  undated.ok && undated.rows.length === 0,
  undated.ok ? `${undated.rows.length} row(s)` : undated.error);

// 5. A printed legacy certificate still verifies.
const legacy = await lookupBySerial('400102');
check('a printed legacy certificate still verifies',
  legacy.ok && legacy.rows.length === 1 && legacy.rows[0].certificate_number === '400102',
  legacy.ok ? `${legacy.rows.length} row(s)` : legacy.error);

// 6. The national-ID path applies the same rule.
const byId = await lookupByNationalId();
check('the national-ID path returns the issued certificate only',
  byId.ok && byId.rows.length === 1 && byId.rows[0].certificate_number === '400213',
  byId.ok ? `${byId.rows.length} row(s)` : byId.error);

// 7. A serial with no row answers nothing. This is the not-found behaviour that
//    a non-imported void serial (400194) relies on. It is NOT a cancellation
//    test: no cancellation state exists in this schema and none was exercised.
const absent = await lookupBySerial('499999');
check('a serial with no row answers nothing (not-found, not a cancellation state)',
  absent.ok && absent.rows.length === 0,
  absent.ok ? `${absent.rows.length} row(s)` : absent.error);

// 8. The throttle is untouched.
let throttled = false;
for (let attempt = 1; attempt <= 12; attempt += 1) {
  const response = await lookupBySerial('400999');
  if (!response.ok && /too many verification attempts/.test(response.error)) {
    throttled = true;
    break;
  }
}
check('the per-value throttle still fires', throttled);

const failures = results.filter((r) => !r.pass);
console.log(`\n${results.length - failures.length}/${results.length} cases PASSED`);
if (failures.length > 0) process.exit(1);
