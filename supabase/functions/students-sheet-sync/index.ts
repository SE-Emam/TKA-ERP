// Supabase Edge Function: students-sheet-sync
//
// Fills Rodaina's students sheet — two tabs, الطلاب and ملاحظات المزامنة — from
// the outbox. Two modes: a drain (immediate, called after each event) and a
// reconcile (the nightly pass, which also reports what the sheet cannot show).
//
// This function is the only place a full national ID exists in the clear, and
// only for the moment of sending: it opens the sealed value with the national-ID
// key, posts the row over HTTPS with the shared secret the Apps Script checks,
// and writes one note per attempt. The outbox holds identifiers only; no log
// line, report or error carries a name, a phone number or a number.
//
// Key names, never values, are documented in .env.example:
//   ADMISSIONS_ENCRYPTION_KEY_V1   opens the applicant blob
//   NATIONAL_ID_ENCRYPTION_KEY     opens the sealed national ID
//   STUDENTS_SHEET_URL             the Apps Script webhook Rodaina connects
//   STUDENTS_SHEET_SECRET          the shared secret that script checks

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.118.0';
import { applicantAad, decodeApplicantKey, openApplicantData } from '../_shared/applicantData.ts';
import { decodeKey, openNationalId } from '../_shared/nationalId.ts';
import {
  createStudentsSheetSyncHandler,
  type OutboxRow,
  type SheetRow,
  type SyncNote,
} from './handler.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const ADMISSIONS_KEY_SECRET = Deno.env.get('ADMISSIONS_ENCRYPTION_KEY_V1') ?? '';
const NATIONAL_ID_SECRET = Deno.env.get('NATIONAL_ID_ENCRYPTION_KEY') ?? '';
const SHEET_URL = Deno.env.get('STUDENTS_SHEET_URL') ?? '';
const SHEET_SECRET = Deno.env.get('STUDENTS_SHEET_SECRET') ?? '';

function tryKey<T>(load: () => T): T | null {
  try {
    return load();
  } catch {
    return null;
  }
}

const admissionsKey = tryKey(() => decodeApplicantKey(ADMISSIONS_KEY_SECRET));
const nationalIdKey = tryKey(() => decodeKey(NATIONAL_ID_SECRET));

const CONFIGURED = Boolean(SUPABASE_URL && SERVICE_KEY && SHEET_URL && SHEET_SECRET);
const admin = CONFIGURED
  ? createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
  : null;

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'content-type, x-sync-secret',
  'access-control-allow-methods': 'POST, OPTIONS',
};

function hexToBytes(value: string): Uint8Array {
  const hex = value.startsWith('\\x') ? value.slice(2) : value;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

async function postToSheet(body: unknown): Promise<'ok' | 'failed'> {
  try {
    const res = await fetch(SHEET_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-sheet-secret': SHEET_SECRET },
      body: JSON.stringify(body),
    });
    return res.ok ? 'ok' : 'failed';
  } catch {
    return 'failed';
  }
}

const handle = createStudentsSheetSyncHandler({
  configured: CONFIGURED,

  isAuthorised: (req) => {
    const presented = req.headers.get('x-sync-secret') ?? '';
    // Constant-shape comparison: same length, every byte compared.
    if (presented.length !== SHEET_SECRET.length || presented.length === 0) return false;
    let diff = 0;
    for (let i = 0; i < presented.length; i += 1) {
      diff |= presented.charCodeAt(i) ^ SHEET_SECRET.charCodeAt(i);
    }
    return diff === 0;
  },

  readDue: async (limit) => {
    if (!admin) return [];
    const { data, error } = await admin
      .from('students_sheet_outbox')
      .select('id, event_key, event, student_id, admission_id, attempts')
      .in('status', ['pending', 'failed'])
      .lte('next_attempt_at', new Date().toISOString())
      .order('created_at', { ascending: true })
      .limit(limit);
    if (error || !data) return [];
    return (data as {
      id: string;
      event_key: string;
      event: OutboxRow['event'];
      student_id: string | null;
      admission_id: string | null;
      attempts: number;
    }[]).map((row) => ({
      id: row.id,
      eventKey: row.event_key,
      event: row.event,
      studentId: row.student_id,
      admissionId: row.admission_id,
      attempts: row.attempts,
    }));
  },

  buildRow: async (row) => {
    if (!admin || !admissionsKey) return 'missing';

    const studentId = row.studentId;
    if (!studentId) return 'missing';

    const { data: admissionData, error: admissionError } = await admin
      .from('admissions')
      .select(
        'id, kind, course_id, applicant_user_id, status, study_mode, study_privacy, school_grade, created_at, reviewed_at, applicant_data_ciphertext',
      )
      .eq('applicant_user_id', studentId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (admissionError || !admissionData) return 'missing';

    const admission = admissionData as {
      id: string;
      kind: string;
      course_id: string | null;
      applicant_user_id: string | null;
      status: string;
      study_mode: string;
      study_privacy: string;
      school_grade: string | null;
      created_at: string;
      reviewed_at: string | null;
      applicant_data_ciphertext: string | null;
    };

    let applicant: {
      studentName?: string;
      studentNameAr?: string;
      dateOfBirth?: string;
      address?: string;
      guardianPhone?: string;
      whatsapp?: string;
      email?: string;
    } = {};
    if (admission.applicant_data_ciphertext) {
      try {
        applicant = await openApplicantData(
          hexToBytes(admission.applicant_data_ciphertext),
          admissionsKey,
          applicantAad({
            id: admission.id,
            applicantUserId: admission.applicant_user_id ?? '',
            kind: admission.kind,
            courseId: admission.course_id ?? '',
          }),
        );
      } catch {
        return 'missing';
      }
    }

    // The sheet's key: the full national ID, opened here and nowhere else.
    const { data: privateData, error: privateError } = await admin
      .from('student_private_data')
      .select('national_id_ciphertext, created_at, updated_at')
      .eq('student_id', studentId)
      .maybeSingle();
    if (privateError || !privateData) return 'held';
    if (!nationalIdKey) return 'missing';

    let nationalId = '';
    try {
      nationalId = await openNationalId(
        nationalIdKey,
        hexToBytes((privateData as { national_id_ciphertext: string }).national_id_ciphertext),
      );
    } catch {
      return 'missing';
    }
    if (!nationalId) return 'held';

    const { data: media } = await admin
      .from('student_media')
      .select('updated_at')
      .eq('student_id', studentId)
      .eq('kind', 'photo')
      .maybeSingle();

    const { data: role } = await admin
      .from('user_roles')
      .select('role')
      .eq('user_id', studentId)
      .eq('role', 'student')
      .is('revoked_at', null)
      .maybeSingle();

    let courseTitle: string | null = null;
    if (admission.course_id) {
      const { data: course } = await admin
        .from('courses')
        .select('title')
        .eq('id', admission.course_id)
        .maybeSingle();
      courseTitle = (course as { title: string } | null)?.title ?? null;
    }

    const photoAt = (media as { updated_at: string } | null)?.updated_at ?? null;
    const idAt = (privateData as { updated_at: string }).updated_at;
    const completedAt =
      photoAt && new Date(photoAt) > new Date(idAt) ? photoAt : idAt;

    const sheetRow: SheetRow = {
      studentNationalId: nationalId,
      studentNameAr: applicant.studentNameAr ?? null,
      studentNameEn: applicant.studentName ?? null,
      dateOfBirth: applicant.dateOfBirth ?? null,
      course: courseTitle,
      studyMode: admission.study_mode,
      studyPrivacy: admission.study_privacy,
      address: applicant.address ?? null,
      schoolGrade: admission.school_grade,
      guardianPhone: applicant.guardianPhone ?? null,
      whatsapp: applicant.whatsapp ?? null,
      email: applicant.email ?? null,
      photoStatus: photoAt ? 'uploaded' : 'not provided',
      photoReference: photoAt ? studentId : null,
      approvalStatus: admission.status,
      studentRole: role ? 'granted' : 'not granted',
      registeredAt: admission.created_at,
      approvedAt: admission.reviewed_at,
      dataCompletedAt: completedAt,
      lastSyncAt: new Date().toISOString(),
      syncStatus: 'ok',
    };
    return sheetRow;
  },

  sendRow: async ({ eventKey, row }) => postToSheet({ tab: 'students', eventKey, row }),

  sendNote: async (note: SyncNote) =>
    void (await postToSheet({
      tab: 'sync',
      note: {
        time: note.at,
        key: note.key,
        event: note.event,
        outcome: note.outcome,
        errorCode: note.errorCode,
        attempt: note.attempt,
      },
    })),

  markSent: async (id, at) => {
    if (!admin) return;
    await admin
      .from('students_sheet_outbox')
      .update({ status: 'sent', sent_at: at, updated_at: at, last_error_code: null })
      .eq('id', id);
  },

  markFailed: async (id, attempts, errorCode, nextAttemptAt) => {
    if (!admin) return;
    await admin
      .from('students_sheet_outbox')
      .update({
        status: 'failed',
        attempts,
        last_error_code: errorCode,
        next_attempt_at: nextAttemptAt,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id);
  },

  markHeld: async (id, nextAttemptAt) => {
    if (!admin) return;
    await admin
      .from('students_sheet_outbox')
      .update({
        status: 'held',
        last_error_code: 'national_id_missing',
        next_attempt_at: nextAttemptAt,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id);
  },

  countOpen: async () => {
    if (!admin) return { held: 0, failed: 0, approvedWithoutRow: 0 };
    const { count: held } = await admin
      .from('students_sheet_outbox')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'held');
    const { count: failed } = await admin
      .from('students_sheet_outbox')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'failed');
    const { count: approved } = await admin
      .from('admissions')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'approved');
    const { count: queued } = await admin
      .from('students_sheet_outbox')
      .select('id', { count: 'exact', head: true })
      .eq('event', 'approved');
    return {
      held: held ?? 0,
      failed: failed ?? 0,
      approvedWithoutRow: Math.max((approved ?? 0) - (queued ?? 0), 0),
    };
  },

  // Codes only: no event key, no id, no value reaches our log.
  logCode: (code) => console.error(`students-sheet-sync ${code}`),
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const res = await handle(req);
  for (const [key, value] of Object.entries(CORS)) res.headers.set(key, value);
  return res;
});
