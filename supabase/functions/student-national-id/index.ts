// Supabase Edge Function: student-national-id
//
// The trusted write path for a student's national ID (finding A11, option A).
// The key that produces the ciphertext and the lookup index exists only in this
// function's environment; the database receives ciphertext and an HMAC, never a
// plaintext national ID and never the key.
//
// Authorisation, since 2026-12-20: an administrator, or the student themselves
// for their own record once their application is approved (approved plan rev 7,
// section 4.2). The student types fourteen digits only; the date of birth comes
// from the sealed application, which this function can open.
//
// Key names, never values, are documented in .env.example:
//   NATIONAL_ID_ENCRYPTION_KEY  base64 or hex, 32 bytes, AES-256-GCM
//   NATIONAL_ID_LOOKUP_KEY      base64 or hex, 32 bytes, HMAC-SHA256 index

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.118.0';
import { computeLookupHmac, decodeKey, sealNationalId } from '../_shared/nationalId.ts';
import { applicantAad, decodeApplicantKey, openApplicantData } from '../_shared/applicantData.ts';
import { createStudentNationalIdHandler, type Caller } from './handler.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const ENCRYPTION_SECRET = Deno.env.get('NATIONAL_ID_ENCRYPTION_KEY') ?? '';
const LOOKUP_SECRET = Deno.env.get('NATIONAL_ID_LOOKUP_KEY') ?? '';
// Only the student path needs this one: it opens the approved application to
// read the date of birth, so the family is never asked for it twice.
const ADMISSIONS_KEY_SECRET = Deno.env.get('ADMISSIONS_ENCRYPTION_KEY_V1') ?? '';

let encryptionKey: Uint8Array | null = null;
let lookupKey: Uint8Array | null = null;
try {
  encryptionKey = decodeKey(ENCRYPTION_SECRET);
  lookupKey = decodeKey(LOOKUP_SECRET);
} catch {
  encryptionKey = null;
  lookupKey = null;
}

let admissionsKey: Uint8Array | null = null;
try {
  admissionsKey = decodeApplicantKey(ADMISSIONS_KEY_SECRET);
} catch {
  admissionsKey = null;
}

const CONFIGURED = Boolean(SUPABASE_URL && ANON_KEY && SERVICE_KEY && encryptionKey && lookupKey);
const admin = CONFIGURED ? createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } }) : null;

// The same block student-photo carries, so the two functions do not diverge.
// Without it a browser on the public site cannot read any answer from this
// function: the preflight is refused and every real call fails as a CORS error.
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type, apikey, x-client-info, x-locale',
  'access-control-allow-methods': 'POST, OPTIONS',
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });
}

/**
 * The read branch: has this student a national ID saved already?
 *
 * It answers one boolean and never the number. The table it reads denies
 * everyone but the service role, so the answer is computed here and only the
 * boolean leaves. The same two callers the write path allows may ask: the
 * student for their own record, and an administrator.
 */
async function nationalIdState(req: Request, body: Record<string, unknown>): Promise<Response> {
  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) return jsonResponse({ error: 'missing or invalid session' }, 401);
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return jsonResponse({ error: 'missing or invalid session' }, 401);
  const { data, error } = await callerClient(token).auth.getUser();
  if (error || !data?.user) return jsonResponse({ error: 'missing or invalid session' }, 401);

  const studentId = typeof body.student_id === 'string' ? body.student_id.trim() : '';
  if (!UUID.test(studentId)) return jsonResponse({ error: 'invalid request' }, 400);

  let allowed = data.user.id === studentId;
  if (!allowed) {
    const { data: isAdmin, error: adminError } = await callerClient(token).rpc('is_admin');
    allowed = !adminError && isAdmin === true;
  }
  if (!allowed) return jsonResponse({ error: 'not authorized to read a national id' }, 403);
  if (!admin) return jsonResponse({ error: 'could not be read' }, 503);

  const { data: row, error: readError } = await admin
    .from('student_private_data')
    .select('student_id, national_id_ciphertext')
    .eq('student_id', studentId)
    .maybeSingle();
  if (readError) return jsonResponse({ error: 'could not be read' }, 500);
  const ciphertext = (row as { national_id_ciphertext?: string | null } | null)?.national_id_ciphertext;
  return jsonResponse({ saved: Boolean(ciphertext) }, 200);
}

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

  mayWrite: async (caller, studentId) => {
    if (!admin) return null;
    const token = (caller as AuthedCaller).token;
    if (token) {
      const { data, error } = await callerClient(token).rpc('is_admin');
      if (!error && data === true) return 'admin' as const;
    }
    // The student themselves, and only for their own record, and only once an
    // approved application exists for them.
    if (caller.id !== studentId) return null;
    const { data, error } = await admin
      .from('admissions')
      .select('id')
      .eq('applicant_user_id', studentId)
      .eq('status', 'approved')
      .limit(1)
      .maybeSingle();
    if (error || !data) return null;
    return 'self' as const;
  },

  applicationDateOfBirth: async (studentId) => {
    if (!admin || !admissionsKey) return null;
    const { data, error } = await admin
      .from('admissions')
      .select('id, kind, course_id, applicant_user_id, applicant_data_ciphertext, applicant_data_key_version')
      .eq('applicant_user_id', studentId)
      .eq('status', 'approved')
      .order('reviewed_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !data) return null;
    const row = data as {
      id: string;
      kind: string;
      course_id: string | null;
      applicant_user_id: string | null;
      applicant_data_ciphertext: string | null;
      applicant_data_key_version: number | null;
    };
    if (!row.applicant_data_ciphertext) return null;
    const hex = row.applicant_data_ciphertext.startsWith('\\x')
      ? row.applicant_data_ciphertext.slice(2)
      : row.applicant_data_ciphertext;
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    try {
      const opened = await openApplicantData(
        bytes,
        admissionsKey,
        applicantAad({
          id: row.id,
          applicantUserId: row.applicant_user_id ?? '',
          kind: row.kind,
          courseId: row.course_id ?? '',
        }),
      );
      const value = typeof opened.dateOfBirth === 'string' ? opened.dateOfBirth.trim() : '';
      return value || null;
    } catch {
      return null;
    }
  },

  // The age bands of the courses this student is registered in. The national ID
  // carries a date of birth, and a date that does not fit the programme the
  // student is actually in is worth stopping on: it usually means the number
  // belongs to somebody else.
  enrolledAgeBands: async (studentId) => {
    if (!admin) return [];
    const { data, error } = await admin
      .from('enrollments')
      .select('course:courses(min_age, max_age)')
      .eq('student_id', studentId);
    if (error || !data) return [];
    return (data as Array<{ course: { min_age: number | null; max_age: number | null } | Array<{ min_age: number | null; max_age: number | null }> | null }>)
      .map((row) => (Array.isArray(row.course) ? row.course[0] : row.course))
      .filter((course): course is { min_age: number | null; max_age: number | null } => Boolean(course))
      .map((course) => ({ minAge: course.min_age ?? null, maxAge: course.max_age ?? null }));
  },

  isBlocked: async (hmac) => {
    if (!admin) return false;
    const hex = '\\x' + Array.from(hmac, (b) => b.toString(16).padStart(2, '0')).join('');
    const { data, error } = await admin
      .from('student_blocks')
      .select('id')
      .eq('national_id_lookup_hmac', hex)
      .is('lifted_at', null)
      .limit(1)
      .maybeSingle();
    if (error) return false;
    return Boolean(data);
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
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  try {
    // One read verb, taken before the write handler: it answers whether a
    // national ID is saved for this student, and nothing else.
    if (req.method === 'POST') {
      let peek: unknown = null;
      try {
        peek = await req.clone().json();
      } catch {
        peek = null;
      }
      if (peek && typeof peek === 'object' && (peek as Record<string, unknown>).action === 'state') {
        return await nationalIdState(req, peek as Record<string, unknown>);
      }
    }
    const res = await handle(req);
    for (const [key, value] of Object.entries(CORS)) res.headers.set(key, value);
    return res;
  } catch {
    return new Response(JSON.stringify({ error: 'request failed' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', ...CORS },
    });
  }
});
