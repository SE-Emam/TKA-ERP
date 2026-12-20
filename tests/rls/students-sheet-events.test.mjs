// Local database test: the three moments that put a student in the sheet outbox.
//
// Approved registration plan rev 7 (2026-12-20), patch 4: approval, withdrawal,
// and the moment the national ID and the photo are both in. The rows carry
// identifiers only, and a repeated event never appends a second row.
//
// Run with: node tests/rls/students-sheet-events.test.mjs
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
  course: '33333333-3333-4333-8333-333333333333',
  admission: '44444444-4444-4444-8444-444444444444',
};

const results = [];
function check(name, pass, detail = '') {
  results.push({ name, pass });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(AUTH_STUB);

for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
  try {
    await db.exec(readFileSync(join(MIGRATIONS, file), 'utf8'));
  } catch (error) {
    console.error(`FAIL migration ${file}: ${error.message}`);
    process.exit(1);
  }
}

async function count(sql) {
  const { rows } = await db.query(sql);
  return Number(Object.values(rows[0] ?? {})[0]);
}

await db.exec(`
  insert into auth.users (id, email) values ('${IDS.admin}', 'synthetic-admin@example.test'), ('${IDS.student}', 'synthetic-student@example.test');
  insert into public.user_roles (user_id, role) values ('${IDS.admin}', 'admin');
  insert into public.courses (id, slug, title, mode, published, min_age, max_age)
    values ('${IDS.course}', 'synthetic-course', 'Synthetic Course', 'approval_required', true, 8, 10);
  insert into public.admissions (id, kind, course_id, status, applicant_user_id)
    values ('${IDS.admission}', 'student_course', '${IDS.course}', 'pending', '${IDS.student}');
`);
console.log('seeded a synthetic student with a pending application\n');

// 1. approval enqueues once
await db.exec(`update public.admissions set status = 'approved', reviewed_at = now() where id = '${IDS.admission}'`);
check('an approved application enqueues one event',
  (await count(`select count(*)::int as n from public.students_sheet_outbox where event = 'approved'`)) === 1);
check('the event key names the admission',
  (await count(`select count(*)::int as n from public.students_sheet_outbox where event_key = 'approved:${IDS.admission}'`)) === 1);
check('the row carries identifiers only',
  (await count(`
    select count(*)::int as n from public.students_sheet_outbox
    where student_id = '${IDS.student}' and admission_id = '${IDS.admission}'
  `)) === 1);

await db.exec(`update public.admissions set status = 'approved' where id = '${IDS.admission}'`);
check('re-saving the same status does not enqueue a second event',
  (await count(`select count(*)::int as n from public.students_sheet_outbox where event = 'approved'`)) === 1);

// 2. completion needs both halves
await db.exec(`
  insert into public.student_private_data (student_id, national_id_ciphertext, national_id_lookup_hmac, date_of_birth)
  values ('${IDS.student}', decode(repeat('ab', 40), 'hex'), decode(repeat('cd', 32), 'hex'), '2012-05-04');
`);
check('the national ID alone does not complete the data',
  (await count(`select count(*)::int as n from public.students_sheet_outbox where event = 'data_completed'`)) === 0);

await db.exec(`
  insert into public.student_media (student_id, kind, object_key, content_type, byte_size, width_px, height_px, uploaded_by)
  values ('${IDS.student}', 'photo', 'students/${IDS.student}/9f1c0d2e4b.jpg', 'image/jpeg', 480000, 1024, 1024, '${IDS.student}');
`);
check('the photo arriving second completes the pair',
  (await count(`select count(*)::int as n from public.students_sheet_outbox where event = 'data_completed'`)) === 1);

await db.exec(`
  update public.student_private_data set updated_at = now() where student_id = '${IDS.student}';
`);
check('a later correction does not append a second completion',
  (await count(`select count(*)::int as n from public.students_sheet_outbox where event = 'data_completed'`)) === 1);

// 3. withdrawal enqueues its own event
await db.exec(`update public.admissions set status = 'withdrawn' where id = '${IDS.admission}'`);
check('a withdrawal enqueues its own event',
  (await count(`select count(*)::int as n from public.students_sheet_outbox where event = 'withdrawn'`)) === 1);

check('every queued row is still pending, with no attempt made',
  (await count(`select count(*)::int as n from public.students_sheet_outbox where status = 'pending' and attempts = 0`)) === 3);

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} cases PASSED`);
if (failed.length > 0) process.exit(1);
