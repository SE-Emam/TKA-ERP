// Supabase Edge Function: student-national-id
//
// The trusted write path for a student's national ID (finding A11, option A).
// The key that produces the ciphertext and the lookup index exists only in this
// function's environment; the database receives ciphertext and an HMAC, never a
// plaintext national ID and never the key.
//
// Authorisation: an administrator, checked server-side with the caller's own
// token. Widening this to a specific staff grant is a decision recorded in the
// patch note, not an assumption made here.
//
// Key names, never values, are documented in .env.example:
//   NATIONAL_ID_ENCRYPTION_KEY  base64 or hex, 32 bytes, AES-256-GCM
//   NATIONAL_ID_LOOKUP_KEY      base64 or hex, 32 bytes, HMAC-SHA256 index

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.118.0';
import { computeLookupHmac, decodeKey, sealNationalId } from '../_shared/nationalId.ts';
import { createStudentNationalIdHandler, type Caller } from './handler.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const ENCRYPTION_SECRET = Deno.env.get('NATIONAL_ID_ENCRYPTION_KEY') ?? '';
const LOOKUP_SECRET = Deno.env.get('NATIONAL_ID_LOOKUP_KEY') ?? '';

let encryptionKey: Uint8Array | null = null;
let lookupKey: Uint8Array | null = null;
try {
  encryptionKey = decodeKey(ENCRYPTION_SECRET);
  lookupKey = decodeKey(LOOKUP_SECRET);
} catch {
  encryptionKey = null;
  lookupKey = null;
}

const CONFIGURED = Boolean(SUPABASE_URL && ANON_KEY && SERVICE_KEY && encryptionKey && lookupKey);
const admin = CONFIGURED ? createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } }) : null;

type AuthedCaller = Caller & { token: string };

function callerClient(token: string) {
  return createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  });
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

const handle = createStudentNationalIdHandler({
  configured: CONFIGURED,

  authenticate: async (req) => {
    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) return null;
    const { data, error } = await callerClient(token).auth.getUser();
    if (error || !data?.user) return null;
    return { id: data.user.id, token } satisfies AuthedCaller;
  },

  authorise: async (caller) => {
    const token = (caller as AuthedCaller).token;
    if (!token) return false;
    const { data, error } = await callerClient(token).rpc('is_admin');
    if (error) return false;
    return data === true;
  },

  seal: async (digits) => ({
    ciphertext: await sealNationalId(encryptionKey as Uint8Array, digits),
    hmac: await computeLookupHmac(lookupKey as Uint8Array, digits),
  }),

  save: async (row) => {
    const { error } = await admin!.rpc('upsert_student_private_data', {
      p_student_id: row.student_id,
      p_national_id_ciphertext: toHex(row.ciphertext),
      p_national_id_lookup_hmac: toHex(row.hmac),
      p_date_of_birth: row.date_of_birth,
    });
    if (error) throw new Error('write refused');
  },

  log: (stage) => {
    // Fixed categories only: no value, no student id, no error text.
    console.error(`student-national-id: ${stage}`);
  },
});

Deno.serve(async (req) => {
  try {
    return await handle(req);
  } catch {
    return new Response(JSON.stringify({ error: 'request failed' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});
