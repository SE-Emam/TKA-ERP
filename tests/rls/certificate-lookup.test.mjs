// Local database test: the public certificate lookup no longer returns
// document_url, still answers a valid serial, still answers nothing for an
// unknown one, and still throttles.
//
// Phase 0 audit 2026-12-17, decision 9 (approved by the owner). The test runs
// the repository's real migrations, in order, against an in-process PostgreSQL
// (PGlite), seeds one legacy certificate, and calls the database function as the
// service_role the edge function uses.
//
// Run with: node tests/rls/certificate-lookup.test.mjs
// No network, no hosted project, no real certificate data.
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

const SERIAL = '400213';
const UNKNOWN_SERIAL = '999999';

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

// The lookup is off by default; turn it on for the test only.
await db.exec(`
  update public.certificate_lookup_config set enabled = true, enabled_at = now() where id;
  insert into public.legacy_certificates (serial, printed_name, course_name, issued_month, document_url)
  values ('${SERIAL}', 'Synthetic Student', 'Synthetic Course', '2021-05-01', 'https://drive.example.test/cert.pdf');
`);

async function callAsService(sql) {
  await db.exec('reset role');
  await db.exec('set role service_role');
  try {
    const { rows, fields } = await db.query(sql);
    await db.exec('reset role');
    return { ok: true, rows, fields };
  } catch (error) {
    await db.exec('reset role');
    return { ok: false, error: String(error.message) };
  }
}

// 1. The return type itself carries no document_url.
const shape = await db.query(`
  select pg_get_functiondef('public.certificate_lookup_by_serial(text)'::regprocedure) as def
`);
check('the serial function does not declare document_url',
  !String(shape.rows[0].def).includes('document_url'));

const shapeNid = await db.query(`
  select pg_get_functiondef('public.certificate_lookup_by_national_id(text)'::regprocedure) as def
`);
check('the national-ID function does not declare document_url',
  !String(shapeNid.rows[0].def).includes('document_url'));

// 2. A valid serial still answers, without the document link.
const hit = await callAsService(`select * from public.certificate_lookup_by_serial('${SERIAL}')`);
const keys = hit.ok && hit.rows.length > 0 ? Object.keys(hit.rows[0]).sort() : [];
check('a valid serial still returns its certificate',
  hit.ok && hit.rows.length === 1 && hit.rows[0].certificate_number === SERIAL,
  hit.ok ? `${hit.rows.length} row(s)` : hit.error);
check('the answered row has no document_url',
  hit.ok && hit.rows.length === 1 && !('document_url' in hit.rows[0]),
  keys.join(', '));

// 3. An unknown serial answers nothing.
const miss = await callAsService(`select * from public.certificate_lookup_by_serial('${UNKNOWN_SERIAL}')`);
check('an unknown serial returns no rows',
  miss.ok && miss.rows.length === 0,
  miss.ok ? `${miss.rows.length} row(s)` : miss.error);

// 4. The per-value throttle still fires (ten attempts in the window).
let throttled = false;
for (let attempt = 1; attempt <= 11; attempt += 1) {
  const response = await callAsService(`select * from public.certificate_lookup_by_serial('${UNKNOWN_SERIAL}')`);
  if (!response.ok && /too many verification attempts/.test(response.error)) {
    throttled = true;
    break;
  }
}
check('the per-value throttle still fires', throttled);

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} cases PASSED`);
if (failed.length > 0) process.exit(1);
