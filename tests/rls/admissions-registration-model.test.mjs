// Local database test: the registration model migration behaves as written.
//
// Approved registration plan rev 7 (2026-12-20), phase P1. The test runs the
// repository's real migrations, in order, against an in-process PostgreSQL
// (PGlite, the same engine as the hosted database) with a stubbed auth schema
// and a stubbed storage schema, then asserts:
//
//   1. the two preference columns and the grade code exist with their defaults
//      and refuse a value outside the allowed set;
//   2. the offline gate is closed by default, opens by one UPDATE, and is
//      readable by anon without any table privilege;
//   3. the duplicate key blocks a second open application and releases on a
//      rejection;
//   4. student_media refuses a key that names the child, a wrong type, an
//      oversized file and a small image, and no client role can read it;
//   5. the students-sheet outbox refuses a duplicate event key and a "sent" row
//      with no send time, and only an administrator can read it;
//   6. the Arabic name column refuses Latin letters and a one-word name;
//   7. the private bucket exists, is not public, and carries the size and type
//      limits the function also enforces.
//
// Run with: npm run test:rls:local
// No network, no hosted project, no live data. Every value below is synthetic.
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
-- The hosted service_role carries bypassrls; a bare PostgreSQL does not.
alter role service_role bypassrls;
grant usage on schema auth to anon, authenticated, service_role;
`;

// The hosted project has a storage schema; a bare PostgreSQL does not. The
// migration creates the bucket only when that schema exists, so the stub is
// what lets this test see the bucket half of it.
const STORAGE_STUB = `
create schema if not exists storage;
create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[],
  created_at timestamptz not null default now()
);
create table if not exists storage.objects (
  id uuid primary key,
  bucket_id text not null references storage.buckets(id),
  name text not null,
  owner uuid
);
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated, service_role;
grant all on storage.buckets to service_role;
grant all on storage.objects to service_role;
`;

const IDS = {
  admin: '11111111-1111-4111-8111-111111111111',
  student: '22222222-2222-4222-8222-222222222222',
  otherStudent: '33333333-3333-4333-8333-333333333333',
  course: '44444444-4444-4444-8444-444444444444',
  group: '55555555-5555-4555-8555-555555555555',
  admissionOne: '66666666-6666-4666-8666-666666666666',
  admissionTwo: '77777777-7777-4777-8777-777777777777',
  admissionThree: '88888888-8888-4888-8888-888888888888',
  mediaOne: '99999999-9999-4999-8999-999999999999',
  outboxOne: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  outboxTwo: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
};

const DUPLICATE_KEY = '\\x' + 'ab'.repeat(32);

const results = [];
function check(name, pass, detail = '') {
  results.push({ name, pass });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

async function asRole(role, sql) {
  await db.exec('reset role');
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

async function expectRefused(name, sql, role = 'service_role') {
  const result = await asRole(role, sql);
  check(name, !result.ok, result.ok ? 'the statement was accepted' : '');
}

async function scalar(sql, role = 'service_role') {
  const result = await asRole(role, sql);
  if (!result.ok) throw new Error(`${sql}: ${result.error}`);
  const row = result.rows[0] ?? {};
  return Object.values(row)[0];
}

const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(AUTH_STUB);
await db.exec(STORAGE_STUB);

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

// Synthetic fixture: one admin, two students, one course, one group.
try {
  await db.exec(`
    insert into auth.users (id, email) values
      ('${IDS.admin}', 'synthetic-admin@example.test'),
      ('${IDS.student}', 'synthetic-student@example.test'),
      ('${IDS.otherStudent}', 'synthetic-other@example.test');
    insert into public.user_roles (user_id, role) values ('${IDS.admin}', 'admin');
    insert into public.courses (id, slug, title, mode, published, min_age, max_age)
      values ('${IDS.course}', 'synthetic-course', 'Synthetic Course', 'approval_required', true, 8, 10);
  `);
} catch (error) {
  console.error(`FAIL seeding the fixture: ${error.message}`);
  process.exit(1);
}
console.log('seeded a synthetic admin, two students and one course\n');

// --- 1. the preference columns and the grade code ---------------------------
await db.exec(`
  insert into public.admissions (id, kind, course_id, status)
  values ('${IDS.admissionOne}', 'student_course', '${IDS.course}', 'pending');
`);
check('a new application defaults to online and group',
  (await scalar(`select study_mode || '/' || study_privacy as v from public.admissions where id = '${IDS.admissionOne}'`)) === 'online/group');
check('a new application carries no grade yet',
  (await scalar(`select school_grade is null as v from public.admissions where id = '${IDS.admissionOne}'`)) === true);
await expectRefused('an unknown study mode is refused', `
  insert into public.admissions (id, kind, course_id, study_mode)
  values (gen_random_uuid(), 'student_course', '${IDS.course}', 'hybrid');
`);
await expectRefused('an unknown privacy value is refused', `
  insert into public.admissions (id, kind, course_id, study_privacy)
  values (gen_random_uuid(), 'student_course', '${IDS.course}', 'shared');
`);
await expectRefused('a grade label with a space and a capital is refused', `
  insert into public.admissions (id, kind, course_id, school_grade)
  values (gen_random_uuid(), 'student_course', '${IDS.course}', 'Primary 2');
`);
const gradeAccepted = await asRole('service_role', `
  update public.admissions set school_grade = 'primary-2' where id = '${IDS.admissionOne}';
`);
check('an approved-style grade code is accepted', gradeAccepted.ok, gradeAccepted.error ?? '');

// --- 2. the offline gate ----------------------------------------------------
check('offline is closed by default',
  (await scalar('select public.admissions_offline_open() as v')) === false);
const acceptingAsAnon = await asRole('anon', 'select public.admissions_accepting() as v');
check('the accepting gate is still closed',
  acceptingAsAnon.ok && acceptingAsAnon.rows[0].v === false, acceptingAsAnon.error ?? '');
const anonRead = await asRole('anon', 'select public.admissions_offline_open() as v');
check('an anonymous visitor can read the offline flag', anonRead.ok && anonRead.rows[0].v === false,
  anonRead.error ?? '');
await expectRefused('an anonymous visitor cannot read the config table', 'select count(*) from public.admissions_config', 'anon');
await db.exec(`update public.admissions_config set offline_open = true where id = 1`);
check('one UPDATE opens offline',
  (await scalar('select public.admissions_offline_open() as v')) === true);
await db.exec(`update public.admissions_config set offline_open = false where id = 1`);

// --- 3. the duplicate key ---------------------------------------------------
await db.exec(`update public.admissions set duplicate_key_hmac = '${DUPLICATE_KEY}' where id = '${IDS.admissionOne}'`);
await expectRefused('a second open application with the same key is refused', `
  insert into public.admissions (id, kind, course_id, duplicate_key_hmac)
  values ('${IDS.admissionTwo}', 'student_course', '${IDS.course}', '${DUPLICATE_KEY}');
`);
await db.exec(`update public.admissions set status = 'rejected' where id = '${IDS.admissionOne}'`);
const reapplied = await asRole('service_role', `
  insert into public.admissions (id, kind, course_id, duplicate_key_hmac)
  values ('${IDS.admissionTwo}', 'student_course', '${IDS.course}', '${DUPLICATE_KEY}');
`);
check('a re-application after a rejection is accepted', reapplied.ok, reapplied.error ?? '');
const duplicateRows = await scalar(`
  select count(*)::int as v from public.admissions where duplicate_key_hmac = '${DUPLICATE_KEY}'
`);
check('the key is held by two rows, one rejected and one pending', duplicateRows === 2,
  `${duplicateRows} rows hold it`);

// --- 4. student_media -------------------------------------------------------
await db.exec(`
  insert into public.student_media
    (id, student_id, kind, object_key, content_type, byte_size, width_px, height_px, uploaded_by)
  values
    ('${IDS.mediaOne}', '${IDS.student}', 'photo',
     'students/${IDS.student}/9f1c0d2e4b.jpg', 'image/jpeg', 480000, 1024, 1024, '${IDS.student}');
`);
check('a photo row with the prescribed key shape is accepted',
  (await scalar(`select count(*)::int as v from public.student_media where student_id = '${IDS.student}'`)) === 1);
await expectRefused('a key that names the child is refused', `
  insert into public.student_media (student_id, object_key, content_type, byte_size, width_px, height_px)
  values ('${IDS.otherStudent}', 'students/ahmed-mohamed/photo.jpg', 'image/jpeg', 400000, 800, 800);
`);
await expectRefused('a second photo for the same student is refused', `
  insert into public.student_media (student_id, object_key, content_type, byte_size, width_px, height_px)
  values ('${IDS.student}', 'students/${IDS.student}/aaaaaaaaaa.jpg', 'image/jpeg', 400000, 800, 800);
`);
await expectRefused('an SVG is refused', `
  insert into public.student_media (student_id, object_key, content_type, byte_size, width_px, height_px)
  values ('${IDS.otherStudent}', 'students/${IDS.otherStudent}/aabbccddee.svg', 'image/svg+xml', 400000, 800, 800);
`);
await expectRefused('a 3 MB file is refused', `
  insert into public.student_media (student_id, object_key, content_type, byte_size, width_px, height_px)
  values ('${IDS.otherStudent}', 'students/${IDS.otherStudent}/aabbccddee.jpg', 'image/jpeg', 3145728, 800, 800);
`);
await expectRefused('a 200 px image is refused', `
  insert into public.student_media (student_id, object_key, content_type, byte_size, width_px, height_px)
  values ('${IDS.otherStudent}', 'students/${IDS.otherStudent}/aabbccddee.jpg', 'image/jpeg', 400000, 200, 200);
`);
const mediaAsStudent = await asRole('authenticated', 'select count(*) from public.student_media');
check('a signed-in student cannot read student_media', !mediaAsStudent.ok,
  mediaAsStudent.ok ? 'the read succeeded' : '');
const mediaAsAnon = await asRole('anon', 'select count(*) from public.student_media');
check('an anonymous visitor cannot read student_media', !mediaAsAnon.ok, mediaAsAnon.ok ? 'the read succeeded' : '');

// --- 5. the students-sheet outbox -------------------------------------------
await db.exec(`
  insert into public.students_sheet_outbox (id, event_key, event, student_id, admission_id)
  values ('${IDS.outboxOne}', 'approved:${IDS.admissionTwo}', 'approved', '${IDS.student}', '${IDS.admissionTwo}');
`);
check('an approved event is queued',
  (await scalar(`select status from public.students_sheet_outbox where id = '${IDS.outboxOne}'`)) === 'pending');
await expectRefused('the same event key twice is refused', `
  insert into public.students_sheet_outbox (event_key, event, student_id)
  values ('approved:${IDS.admissionTwo}', 'approved', '${IDS.student}');
`);
await expectRefused('an unknown event is refused', `
  insert into public.students_sheet_outbox (event_key, event, student_id)
  values ('rejected:${IDS.admissionTwo}', 'rejected', '${IDS.student}');
`);
await expectRefused('a sent row with no send time is refused', `
  insert into public.students_sheet_outbox (id, event_key, event, student_id, status)
  values ('${IDS.outboxTwo}', 'data_completed:${IDS.admissionTwo}', 'data_completed', '${IDS.student}', 'sent');
`);
async function countAsUser(userId, sql) {
  await db.exec('reset role');
  await db.exec(`select set_config('request.jwt.claims', '{"sub":"${userId}"}', false)`);
  await db.exec('set role authenticated');
  try {
    const { rows } = await db.query(sql);
    return { ok: true, rows };
  } catch (error) {
    return { ok: false, error: String(error.message) };
  } finally {
    await db.exec('reset role');
  }
}

const outboxAsStudent = await countAsUser(IDS.student, 'select count(*)::int as n from public.students_sheet_outbox');
check('a non-admin reads no outbox rows',
  outboxAsStudent.ok && Number(outboxAsStudent.rows[0].n) === 0,
  outboxAsStudent.error ?? '');
const outboxAsAdmin = await countAsUser(IDS.admin, 'select count(*)::int as n from public.students_sheet_outbox');
check('an administrator reads the outbox',
  outboxAsAdmin.ok && Number(outboxAsAdmin.rows[0].n) === 1, outboxAsAdmin.error ?? '');

// --- 6. the Arabic name -----------------------------------------------------
await db.exec(`insert into public.profiles (id, display_name, display_name_ar)
  values ('${IDS.student}', 'Synthetic Student', 'طالب تجريبي للاختبار')`);
check('an Arabic name is stored beside the English one',
  (await scalar(`select display_name_ar from public.profiles where id = '${IDS.student}'`)) === 'طالب تجريبي للاختبار');
await expectRefused('a Latin name in the Arabic column is refused', `
  insert into public.profiles (id, display_name, display_name_ar)
  values ('${IDS.otherStudent}', 'Synthetic Other', 'Ahmed Mohamed Ali');
`);
await expectRefused('a one-word Arabic name is refused', `
  insert into public.profiles (id, display_name, display_name_ar)
  values ('${IDS.otherStudent}', 'Synthetic Other', 'أحمد');
`);
await expectRefused('an Arabic name carrying an Arabic-Indic digit is refused', `
  insert into public.profiles (id, display_name, display_name_ar)
  values ('${IDS.otherStudent}', 'Synthetic Other', 'أحمد ٢ محمد');
`);

// --- 7. the group's mode ----------------------------------------------------
await db.exec(`
  insert into public.groups (id, course_id, code, level_name, planned_lessons, lesson_minutes, created_by)
  values ('${IDS.group}', '${IDS.course}', 'SYN-01', 'Synthetic Level', 8, 60, '${IDS.admin}');
`);
check('a new group defaults to online',
  (await scalar(`select mode from public.groups where id = '${IDS.group}'`)) === 'online');
await expectRefused('an unknown group mode is refused', `
  insert into public.groups (course_id, code, level_name, planned_lessons, lesson_minutes, created_by, mode)
  values ('${IDS.course}', 'SYN-02', 'Synthetic Level', 8, 60, '${IDS.admin}', 'hybrid');
`);

// --- 8. the private bucket --------------------------------------------------
const bucket = await asRole('service_role', `
  select public, file_size_limit, array_length(allowed_mime_types, 1) as types
  from storage.buckets where id = 'student-photos'
`);
check('the student-photos bucket exists and is private',
  bucket.ok && bucket.rows[0]?.public === false, bucket.error ?? '');
check('the bucket carries the 2 MB limit',
  bucket.ok && Number(bucket.rows[0]?.file_size_limit) === 2097152);
check('the bucket allows exactly the three image types',
  bucket.ok && Number(bucket.rows[0]?.types) === 3);

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} cases PASSED`);
if (failed.length > 0) process.exit(1);
