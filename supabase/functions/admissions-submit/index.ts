// Supabase Edge Function: admissions-submit
//
// The only write path for a public admission. It authenticates the caller,
// validates the nine fields server-side, seals them as one AES-256-GCM blob and
// writes the row with the service role. The key exists only in this function's
// environment; the browser bundle never sees it and the database never receives
// a plaintext applicant field.
//
// Key names, never values, are documented in .env.example:
//   ADMISSIONS_ENCRYPTION_KEY_V1              32 bytes, base64 or 64 hex, AES-256-GCM
//   ADMISSIONS_ENCRYPTION_KEY_CURRENT_VERSION integer, the version new rows carry

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.118.0';
import {
  applicantAad,
  decodeApplicantKey,
  readKeyVersion,
  sealApplicantData,
} from '../_shared/applicantData.ts';
import { createAdmissionsSubmitHandler } from './handler.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const KEY_SECRET = Deno.env.get('ADMISSIONS_ENCRYPTION_KEY_V1') ?? '';
const KEY_VERSION_SECRET = Deno.env.get('ADMISSIONS_ENCRYPTION_KEY_CURRENT_VERSION') ?? '';

let encryptionKey: Uint8Array | null = null;
let keyVersion = 0;
try {
  encryptionKey = decodeApplicantKey(KEY_SECRET);
  keyVersion = readKeyVersion(KEY_VERSION_SECRET);
} catch {
  encryptionKey = null;
  keyVersion = 0;
}

const CONFIGURED = Boolean(SUPABASE_URL && ANON_KEY && SERVICE_KEY && encryptionKey && keyVersion);
const admin = CONFIGURED
  ? createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
  : null;

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type, apikey, x-client-info, x-locale',
  'access-control-allow-methods': 'POST, OPTIONS',
};

function toHex(bytes: Uint8Array): string {
  return `\\x${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

const handle = createAdmissionsSubmitHandler({
  configured: CONFIGURED,

  readGate: async () => {
    if (!admin) return 'unavailable';
    const { data, error } = await admin.rpc('admissions_accepting');
    if (error) return 'unavailable';
    return data === true ? 'open' : 'closed';
  },

  authenticate: async (req) => {
    const header = req.headers.get('Authorization') ?? '';
    if (!header.startsWith('Bearer ')) return null;
    const token = header.slice('Bearer '.length).trim();
    if (!token) return null;
    const caller = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false },
    });
    const { data, error } = await caller.auth.getUser();
    if (error || !data?.user) return null;
    return { id: data.user.id };
  },

  submit: async ({ applicantUserId, data }) => {
    if (!admin || !encryptionKey) throw new Error('not configured');
    const id = crypto.randomUUID();
    const kind = 'student_course';
    const sealed = await sealApplicantData(
      data,
      encryptionKey,
      keyVersion,
      applicantAad({ id, applicantUserId, kind, courseId: data.courseId }),
    );
    const { error } = await admin.from('admissions').insert({
      id,
      kind,
      course_id: data.courseId,
      applicant_user_id: applicantUserId,
      submitted_by: applicantUserId,
      applicant_data_ciphertext: toHex(sealed),
      applicant_data_key_version: keyVersion,
    });
    if (error) {
      const wrapped = new Error('insert refused');
      wrapped.name = 'InsertRefused';
      throw wrapped;
    }
    return { admissionId: id };
  },

  // Only a code, never a value: no applicant field can reach the log.
  logCode: (code) => console.error(`admissions-submit ${code}`),
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const res = await handle(req);
  for (const [key, value] of Object.entries(CORS)) res.headers.set(key, value);
  return res;
});
