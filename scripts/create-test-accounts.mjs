/**
 * Creates the five test accounts on a Supabase project.
 *
 * The synthetic seed (supabase/migrations/20261104000000_synthetic_seed_data.sql)
 * already contains the profile rows, the role assignments and the account
 * states under fixed identifiers, so the accounts have to be created with
 * exactly those identifiers for the roles to line up.
 *
 * Requirements:
 *   - SUPABASE_SERVICE_ROLE_KEY in .env.local (server-side only, never VITE_*)
 *   - the project URL in VITE_SUPABASE_URL
 *
 * Run: node scripts/create-test-accounts.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readLocalEnv() {
  const file = path.join(root, '.env.local');
  if (!fs.existsSync(file)) return {};
  const values = {};
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match) values[match[1]] = match[2].trim().replace(/^["']|["']$/g, '');
  }
  return values;
}

const local = readLocalEnv();
const url = (process.env.VITE_SUPABASE_URL || local.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || local.SUPABASE_SERVICE_ROLE_KEY || '';
// Security review 2026-12-14, finding A4: no password is stored in the
// repository. Supply it through the environment; the script stops before it
// talks to any project when it is missing.
const password = process.env.TKA_TEST_PASSWORD || '';

if (!url) {
  console.error('VITE_SUPABASE_URL is missing from .env.local');
  process.exit(2);
}
if (!serviceKey) {
  console.error('SUPABASE_SERVICE_ROLE_KEY is missing. It is a server-side secret and is never committed.');
  process.exit(2);
}
if (!password) {
  console.error('TKA_TEST_PASSWORD is missing. It is supplied through the environment and is never committed.');
  process.exit(2);
}

// The identifiers the synthetic seed expects.
const accounts = [
  { id: 'aaaaaaaa-0000-0000-0000-000000000001', email: 'admin@tka.test', name: 'Demo Admin 001' },
  { id: 'aaaaaaaa-0000-0000-0000-000000000002', email: 'supervisor@tka.test', name: 'Demo Supervisor 001' },
  { id: 'aaaaaaaa-0000-0000-0000-000000000003', email: 'trainer@tka.test', name: 'Demo Trainer 001' },
  { id: 'aaaaaaaa-0000-0000-0000-000000000004', email: 'student@tka.test', name: 'Demo Student 001' },
  { id: 'aaaaaaaa-0000-0000-0000-000000000005', email: 'guardian@tka.test', name: 'Demo Guardian 001' },
];

const headers = {
  apikey: serviceKey,
  Authorization: `Bearer ${serviceKey}`,
  'Content-Type': 'application/json',
};

async function request(method, endpoint, body) {
  const response = await fetch(`${url}${endpoint}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let parsed = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = { message: text };
  }
  return { status: response.status, body: parsed };
}

let created = 0;
let updated = 0;

for (const account of accounts) {
  const payload = {
    id: account.id,
    email: account.email,
    password,
    email_confirm: true,
    user_metadata: { display_name: account.name },
  };

  const create = await request('POST', '/auth/v1/admin/users', payload);
  if (create.status === 200 || create.status === 201) {
    created += 1;
    console.log(`created  ${account.email}`);
    continue;
  }

  // Already exists: refresh the password and the confirmation state.
  const update = await request(
    'PUT',
    `/auth/v1/admin/users/${account.id}`,
    { password, email_confirm: true, user_metadata: { display_name: account.name } },
  );
  if (update.status === 200) {
    updated += 1;
    console.log(`updated  ${account.email}`);
  } else {
    console.error(`FAILED   ${account.email}: ${create.status} ${JSON.stringify(create.body)}`);
    process.exitCode = 1;
  }
}

console.log(`\n${created} created, ${updated} updated, ${accounts.length} accounts expected on ${url}`);
