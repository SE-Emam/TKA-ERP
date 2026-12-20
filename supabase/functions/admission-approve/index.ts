// Supabase Edge Function: admission-approve
//
// One approval, one action (owner decision D6, 2026-12-20): open the applicant's
// sealed data to find the email, reuse or invite that account, then approve,
// bind, grant the student role and enrol in one database transaction.
//
// Only an administrator (or a supervisor holding the admissions.review grant)
// can call it: the database function re-checks that against the caller's own
// token, which this function forwards rather than replacing with the service
// role. The service role is used only to read the row and to invite.
//
// Key names, never values, are documented in .env.example:
//   ADMISSIONS_ENCRYPTION_KEY_V1              32 bytes, base64 or 64 hex, AES-256-GCM
//   ADMISSIONS_ENCRYPTION_KEY_CURRENT_VERSION integer, the version new rows carry
//   SITE_URL                                  where an invited student lands

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.118.0';
import {
  applicantAad,
  decodeApplicantKey,
  openApplicantData,
} from '../_shared/applicantData.ts';
import { createAdmissionApproveHandler, type AdmissionRow } from './handler.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const KEY_SECRET = Deno.env.get('ADMISSIONS_ENCRYPTION_KEY_V1') ?? '';
const SITE_URL = (Deno.env.get('SITE_URL') ?? '').replace(/\/+$/, '');

let encryptionKey: Uint8Array | null = null;
try {
  encryptionKey = decodeApplicantKey(KEY_SECRET);
} catch {
  encryptionKey = null;
}

const CONFIGURED = Boolean(SUPABASE_URL && ANON_KEY && SERVICE_KEY && encryptionKey);
const admin = CONFIGURED
  ? createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
  : null;

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type, apikey, x-client-info, x-locale',
  'access-control-allow-methods': 'POST, OPTIONS',
};

/** The sealed column arrives as `\\x` + hex from PostgREST. */
function hexToBytes(value: string): Uint8Array {
  const hex = value.startsWith('\\x') ? value.slice(2) : value;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

const handle = createAdmissionApproveHandler({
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
    return { id: data.user.id, token };
  },

  readAdmission: async (admissionId): Promise<AdmissionRow | null> => {
    if (!admin) return null;
    const { data, error } = await admin
      .from('admissions')
      .select('status, applicant_user_id, kind, course_id, applicant_data_ciphertext, applicant_data_key_version')
      .eq('id', admissionId)
      .maybeSingle();
    if (error || !data) return null;
    const row = data as {
      status: string;
      applicant_user_id: string | null;
      kind: string;
      course_id: string | null;
      applicant_data_ciphertext: string | null;
      applicant_data_key_version: number | null;
    };
    if (!row.applicant_data_ciphertext) {
      // No sealed data: nothing to invite from. The row still exists, so the
      // caller gets "unavailable" rather than "not found".
      return {
        id: admissionId,
        status: row.status,
        applicantUserId: row.applicant_user_id,
        kind: row.kind,
        courseId: row.course_id,
        keyVersion: 0,
        sealed: new Uint8Array(0),
      };
    }
    return {
      id: admissionId,
      status: row.status,
      applicantUserId: row.applicant_user_id,
      kind: row.kind,
      courseId: row.course_id,
      keyVersion: row.applicant_data_key_version ?? 0,
      sealed: hexToBytes(row.applicant_data_ciphertext),
    };
  },

  applicantEmail: async (row) => {
    if (!encryptionKey || row.sealed.length === 0) return null;
    const opened = await openApplicantData(
      row.sealed,
      encryptionKey,
      // A public application bound its blob to the empty marker, not to a user.
      applicantAad({
        id: row.id,
        applicantUserId: row.applicantUserId ?? '',
        kind: row.kind,
        courseId: row.courseId ?? '',
      }),
    );
    const email = typeof opened.email === 'string' ? opened.email.trim() : '';
    return email ? email : null;
  },

  findUserByEmail: async (email) => {
    if (!admin) return null;
    const { data, error } = await admin.rpc('user_id_by_email', { p_email: email });
    if (error) return null;
    return typeof data === 'string' ? data : null;
  },

  invite: async (email) => {
    if (!admin) return null;
    const { data, error } = await admin.auth.admin.inviteUserByEmail(
      email,
      SITE_URL ? { redirectTo: `${SITE_URL}/ar/login` } : undefined,
    );
    if (error || !data?.user) return null;
    return { userId: data.user.id };
  },

  approve: async ({ admissionId, groupId, studentUserId, token }) => {
    if (!admin) throw new Error('not configured');
    // The database call carries the operator's own token, so the function's
    // authorisation check runs as them, not as the service role.
    const asCaller = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false },
    });
    const { data, error } = await asCaller.rpc('approve_and_enroll_admission', {
      p_admission_id: admissionId,
      p_group_id: groupId,
      p_student_user_id: studentUserId,
    });
    if (error) throw new Error(error.message);
    return { enrollmentId: String(data) };
  },

  logCode: (code) => console.error(`admission-approve ${code}`),
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const res = await handle(req);
  for (const [key, value] of Object.entries(CORS)) res.headers.set(key, value);
  return res;
});
