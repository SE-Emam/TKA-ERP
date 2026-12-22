/**
 * The absence-excuse service (item 1b, 2026-12-21).
 *
 * Two calls and nothing else:
 *   * `submit_absence_excuse(p_attendance_id, p_reason)` stores one request for
 *     one of the linked student's recorded absences. The database checks the
 *     link, the role and the absence itself; this module checks the length
 *     first so the guardian reads the sentence before the request leaves.
 *   * `guardian_absence_excuses(p_student_id)` returns the guardian's own
 *     requests for that student, so the desk can say "under review" without
 *     pretending anything was approved.
 *
 * The table behind both is closed to direct reads and writes, so nothing here
 * queries it. A project without the migration answers "not switched on", and
 * that state is never reported as a saved request.
 */
import { supabase } from '../../lib/supabase/client';
import { humanMessage } from '../../lib/humanMessage';
import {
  classifyExcuseSubmit,
  excuseStatusLabel,
  isMissingExcuseFunction,
  normalizeExcuseReason,
  validateExcuseReason,
  type ExcuseLocale,
  type ExcuseSubmitResult,
} from './guardianExcuseForm';

export interface GuardianExcuseRow {
  id: string;
  attendanceId: string;
  /** The stored status, exactly as the database holds it. */
  status: string;
  /** The sentence for that status, or null when the status is unknown. */
  statusLabel: string | null;
  reason: string;
  submittedAt: string;
  reviewedAt: string | null;
}

export type GuardianExcusesState = 'ready' | 'empty' | 'unavailable' | 'error';

export interface GuardianExcusesRead {
  state: GuardianExcusesState;
  rows: GuardianExcuseRow[];
  message: string | null;
}

function notConfiguredMessage(locale: ExcuseLocale): string {
  return locale === 'ar'
    ? 'الاتصال بالخدمة غير مهيأ في هذه النسخة، فمفيش إرسال ولا قراءة للأعذار.'
    : 'The service connection is not configured in this build, so excuses cannot be sent or read.';
}

/** Stores one request. Only a returned id counts as submitted. */
export async function submitAbsenceExcuse(input: {
  attendanceId: string;
  reason: string;
  locale: ExcuseLocale;
}): Promise<ExcuseSubmitResult> {
  const { attendanceId, reason, locale } = input;

  const invalid = validateExcuseReason(reason, locale);
  if (invalid) return { state: 'error', message: humanMessage(invalid) };

  if (!attendanceId) {
    return {
      state: 'error',
      message: humanMessage(
        locale === 'ar'
          ? 'اختر الجلسة اللي حصل فيها الغياب الأول.'
          : 'Choose the session the absence belongs to first.',
      ),
    };
  }

  if (!supabase) {
    return { state: 'error', message: humanMessage(notConfiguredMessage(locale)) };
  }

  const { data, error } = await supabase.rpc('submit_absence_excuse', {
    p_attendance_id: attendanceId,
    p_reason: normalizeExcuseReason(reason),
  });

  return classifyExcuseSubmit({ data, error, locale, mark: humanMessage });
}

function mapExcuseRow(raw: unknown, locale: ExcuseLocale): GuardianExcuseRow | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const id = typeof record.excuse_id === 'string' ? record.excuse_id : '';
  const attendanceId = typeof record.attendance_id === 'string' ? record.attendance_id : '';
  const status = typeof record.status === 'string' ? record.status : '';
  if (!id || !attendanceId || !status) return null;
  return {
    id,
    attendanceId,
    status,
    statusLabel: excuseStatusLabel(status, locale),
    reason: typeof record.reason === 'string' ? record.reason : '',
    submittedAt: typeof record.submitted_at === 'string' ? record.submitted_at : '',
    reviewedAt: typeof record.reviewed_at === 'string' ? record.reviewed_at : null,
  };
}

/** Reads the guardian's own requests for one linked student. */
export async function readGuardianExcuses(studentId: string, locale: ExcuseLocale): Promise<GuardianExcusesRead> {
  if (!supabase) {
    return { state: 'error', rows: [], message: humanMessage(notConfiguredMessage(locale)) };
  }

  const { data, error } = await supabase.rpc('guardian_absence_excuses', { p_student_id: studentId });

  if (error) {
    if (isMissingExcuseFunction(error)) {
      return { state: 'unavailable', rows: [], message: null };
    }
    const code = String((error as { code?: unknown }).code ?? '');
    const message = String((error as { message?: unknown }).message ?? error);
    if (code === '42501' || message.includes('not_linked') || message.includes('not_authorized')) {
      return {
        state: 'error',
        rows: [],
        message: humanMessage(
          locale === 'ar'
            ? 'حسابك مش مرتبط بالطالب المطلوب، فمفيش أعذار تتعرض.'
            : 'This account is not linked to that student, so no excuses are shown.',
        ),
      };
    }
    return { state: 'error', rows: [], message };
  }

  const rows = (Array.isArray(data) ? data : [])
    .map((row) => mapExcuseRow(row, locale))
    .filter((row): row is GuardianExcuseRow => row !== null);

  return { state: rows.length === 0 ? 'empty' : 'ready', rows, message: null };
}

/**
 * The label to show beside an attendance row, keyed by attendance id. A live
 * request outranks a decided one for the same session, because the session can
 * only hold one live request at a time.
 */
export function excuseLabelsByAttendance(rows: GuardianExcuseRow[]): Record<string, string> {
  const labels: Record<string, string> = {};
  for (const row of rows) {
    if (!row.statusLabel) continue;
    const current = labels[row.attendanceId];
    if (current && row.status !== 'submitted') continue;
    labels[row.attendanceId] = row.statusLabel;
  }
  return labels;
}
