// Supabase Edge Function: admissions-read
//
// Decrypts one applicant's sealed details for an authenticated administrator.
// Decryption happens here, server-side, with the key for the row's own key
// version; the browser never receives the key or the ciphertext. Every view
// writes an audit_events row before the data is returned.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.118.0';
import {
  applicantAad,
  decodeApplicantKey,
  openApplicantData,
  type ApplicantData,
} from '../_shared/applicantData.ts';
import { createAdmissionsReadHandler, type AdmissionRow, type Caller } from './handler.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const CONFIGURED = Boolean(SUPABASE_URL && ANON_KEY && SERVICE_KEY);
const admin = CONFIGURED
  ? createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
  : null;

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type, apikey, x-client-info, x-locale',
  'access-control-allow-methods': 'POST, OPTIONS',
};

/** The key that sealed a given version. Older versions stay readable. */
function keyForVersion(version: number): Uint8Array | null {
  if (!Number.isInteger(version) || version < 1 || version > 255) return null;
  try {
    return decodeApplicantKey(Deno.env.get(`ADMISSIONS_ENCRYPTION_KEY_V${version}`) ?? '');
  } catch {
    return null;
  }
}

function hexToBytes(value: string): Uint8Array {
  const hex = value.startsWith('\\x') ? value.slice(2) : value;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

const handle = createAdmissionsReadHandler({
  configured: CONFIGURED,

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
    return { id: data.user.id, token } satisfies Caller;
  },

  // Same shape as the national-ID function: the caller's own token asks the
  // database whether this account is an administrator. Nothing is inferred
  // from the request body.
  authorise: async (caller) => {
    const client = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${caller.token}` } },
      auth: { persistSession: false },
    });
    const { data, error } = await client.rpc('is_admin');
    if (error) return false;
    return data === true;
  },

  loadRow: async (admissionId) => {
    if (!admin) return null;
    const { data, error } = await admin
      .from('admissions')
      .select(
        'id, kind, course_id, applicant_user_id, status, created_at, applicant_data_ciphertext, applicant_data_key_version',
      )
      .eq('id', admissionId)
      .maybeSingle();
    if (error || !data) return null;
    const record = data as Record<string, unknown>;
    const ciphertext = record.applicant_data_ciphertext;
    const keyVersion = Number(record.applicant_data_key_version ?? 0);
    if (typeof ciphertext !== 'string' || !Number.isInteger(keyVersion) || keyVersion < 1) return null;
    const row: AdmissionRow = {
      id: String(record.id),
      kind: String(record.kind),
      courseId: String(record.course_id ?? ''),
      applicantUserId: String(record.applicant_user_id ?? ''),
      status: String(record.status),
      createdAt: String(record.created_at),
      keyVersion,
      sealed: hexToBytes(ciphertext),
    };
    return row;
  },

  open: async (row) => {
    const key = keyForVersion(row.keyVersion);
    if (!key) throw new Error('key version is not configured');
    return openApplicantData(
      row.sealed,
      key,
      applicantAad({
        id: row.id,
        applicantUserId: row.applicantUserId,
        kind: row.kind,
        courseId: row.courseId,
      }),
    ) as Promise<ApplicantData>;
  },

  audit: async ({ actorId, admissionId, keyVersion }) => {
    if (!admin) throw new Error('not configured');
    const { error } = await admin.from('audit_events').insert({
      actor_id: actorId,
      action_key: 'admissions.applicant_data.viewed',
      subject_type: 'admission',
      subject_id: admissionId,
      metadata: { key_version: keyVersion },
    });
    if (error) throw new Error('audit refused');
  },

  logCode: (code) => console.error(`admissions-read ${code}`),
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const res = await handle(req);
  for (const [key, value] of Object.entries(CORS)) res.headers.set(key, value);
  return res;
});
