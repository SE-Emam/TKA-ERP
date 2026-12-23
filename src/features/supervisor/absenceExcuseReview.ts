/**
 * The absence-excuse review queue's rules (owner decisions 1-3, 2026-12-22).
 *
 * Pure module: no Supabase, no React and no imports at all, so the rules are
 * tested directly. The caller passes in how a message is marked as final for
 * the shared error panel, which keeps that wiring visible at the call site.
 *
 * Two things this file refuses to do: it never turns a failed read into "no
 * requests waiting", and it never turns a refused decision into a decision.
 */

export type ReviewLocale = 'ar' | 'en';
export type MarkMessage = (message: string) => string;

const identity: MarkMessage = (message) => message;

export interface SupervisorExcuseRow {
  excuseId: string;
  status: string;
  statusLabel: string | null;
  reason: string;
  submittedAt: string;
  reviewedAt: string | null;
  reviewNote: string | null;
  studentId: string;
  /** Null when the reviewer may not read this course's students. */
  studentName: string | null;
  groupCode: string;
  courseTitle: string;
  lessonStartsAt: string | null;
  sessionNumber: number | null;
  attendanceStatus: string;
}

export type QueueState = 'ready' | 'empty' | 'unavailable' | 'error';

export interface QueueRead {
  state: QueueState;
  rows: SupervisorExcuseRow[];
  message: string | null;
}

export function excuseStatusLabel(status: string, locale: ReviewLocale): string | null {
  const ar = locale === 'ar';
  switch (status) {
    case 'submitted':
      return ar ? 'قيد المراجعة' : 'Under review';
    case 'approved':
      return ar ? 'معتمد' : 'Approved';
    case 'rejected':
      return ar ? 'مرفوض' : 'Rejected';
    default:
      return null;
  }
}

/** True when the function is absent: the migration has not been applied yet. */
export function isMissingReviewFunction(error: unknown): boolean {
  if (!error) return false;
  const code = String((error as { code?: unknown }).code ?? '');
  if (code === 'PGRST202') return true;
  const message = String((error as { message?: unknown }).message ?? error).toLowerCase();
  return (
    message.includes('could not find the function') ||
    message.includes('public.review_absence_excuse') ||
    message.includes('public.supervisor_absence_excuses') ||
    (message.includes('does not exist') &&
      (message.includes('review_absence_excuse') || message.includes('supervisor_absence_excuses')))
  );
}

function mapRow(raw: unknown, locale: ReviewLocale): SupervisorExcuseRow | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const excuseId = typeof record.excuse_id === 'string' ? record.excuse_id : '';
  if (!excuseId) return null;
  const status = typeof record.status === 'string' ? record.status : '';
  return {
    excuseId,
    status,
    statusLabel: excuseStatusLabel(status, locale),
    reason: typeof record.reason === 'string' ? record.reason : '',
    submittedAt: typeof record.submitted_at === 'string' ? record.submitted_at : '',
    reviewedAt: typeof record.reviewed_at === 'string' ? record.reviewed_at : null,
    reviewNote: typeof record.review_note === 'string' ? record.review_note : null,
    studentId: typeof record.student_id === 'string' ? record.student_id : '',
    studentName: typeof record.student_display_name === 'string' ? record.student_display_name : null,
    groupCode: typeof record.group_code === 'string' ? record.group_code : '',
    courseTitle: typeof record.course_title === 'string' ? record.course_title : '',
    lessonStartsAt: typeof record.lesson_starts_at === 'string' ? record.lesson_starts_at : null,
    sessionNumber: typeof record.session_number === 'number' ? record.session_number : null,
    attendanceStatus: typeof record.attendance_status === 'string' ? record.attendance_status : '',
  };
}

export function classifyQueueRead(input: {
  data: unknown;
  error: unknown;
  locale: ReviewLocale;
  mark?: MarkMessage;
}): QueueRead {
  const { data, error, locale } = input;
  const mark = input.mark ?? identity;

  if (error) {
    if (isMissingReviewFunction(error)) {
      return {
        state: 'unavailable',
        rows: [],
        message: mark(
          locale === 'ar'
            ? 'شاشة مراجعة الأعذار لسه مش مفعّلة على الخادم. مش معناها إن مفيش طلبات — الطلبات المحفوظة هتظهر بعد تفعيلها.'
            : 'The excuse review screen is not switched on for this project yet. That is not a statement that nothing is waiting; stored requests appear once it is.',
        ),
      };
    }
    const code = String((error as { code?: unknown }).code ?? '');
    const message = String((error as { message?: unknown }).message ?? error);
    if (code === '42501' || message.includes('not_authorized')) {
      return {
        state: 'error',
        rows: [],
        message: mark(
          locale === 'ar'
            ? 'مراجعة الأعذار متاحة للمشرف الممنوح attendance.approve على مجموعة الجلسة أو مقررها، وللإدارة.'
            : 'Excuse review is for a supervisor granted attendance.approve on the session’s group or course, and for the administrator.',
        ),
      };
    }
    return { state: 'error', rows: [], message };
  }

  const rows = (Array.isArray(data) ? data : [])
    .map((row) => mapRow(row, locale))
    .filter((row): row is SupervisorExcuseRow => row !== null);

  return {
    state: rows.length === 0 ? 'empty' : 'ready',
    rows,
    message:
      rows.length === 0
        ? mark(
            locale === 'ar'
              ? 'مفيش طلبات أعذار في نطاق صلاحيتك بالفلتر ده.'
              : 'No excuse requests in your scope for this filter.',
          )
        : null,
  };
}

export type DecisionState = 'done' | 'error';

export interface DecisionResult {
  state: DecisionState;
  message: string | null;
}

function decisionCodeMessage(code: string, locale: ReviewLocale): string | null {
  const ar = locale === 'ar';
  switch (code) {
    case 'not_authorized':
      return ar
        ? 'مش من صلاحيتك اعتماد أو رفض الطلب ده.'
        : 'You are not allowed to decide this request.';
    case 'excuse_not_pending':
      return ar
        ? 'الطلب ده اتقرر خلاص. مينفعش يتقرر تاني من الشاشة دي.'
        : 'This request has already been decided and cannot be decided again here.';
    case 'max_excuses_exceeded':
      return ar
        ? 'الطالب وصل حد 3 أعذار معتمدة في المجموعة دي. الطلب الرابع مينفعش يتعتمد.'
        : 'This student already has three approved excuses in this group, so a fourth cannot be approved.';
    case 'excuse_not_found':
      return ar ? 'الطلب مش موجود.' : 'That request does not exist.';
    case 'invalid_decision':
      return ar ? 'القرار غير صحيح.' : 'That decision is not valid.';
    case 'not_authenticated':
      return ar ? 'يرجى تسجيل الدخول للمتابعة.' : 'Please sign in to continue.';
    default:
      return null;
  }
}

/**
 * Decides what one approval or rejection achieved. `done` requires the call to
 * have returned without an error: nothing else counts as a decision.
 */
export function classifyDecision(input: {
  error: unknown;
  locale: ReviewLocale;
  mark?: MarkMessage;
}): DecisionResult {
  const { error, locale } = input;
  const mark = input.mark ?? identity;

  if (!error) return { state: 'done', message: null };

  if (isMissingReviewFunction(error)) {
    return {
      state: 'error',
      message: mark(
        locale === 'ar'
          ? 'خدمة المراجعة لسه مش مفعّلة، والقرار ما اتسجلش.'
          : 'The review service is not switched on yet, so nothing was recorded.',
      ),
    };
  }

  const code = String((error as { code?: unknown }).code ?? '');
  const message = String((error as { message?: unknown }).message ?? error);
  const known =
    decisionCodeMessage(message.split(':').pop()?.trim() ?? '', locale) ??
    decisionCodeMessage(message.trim(), locale);
  if (known) return { state: 'error', message: mark(known) };

  return { state: 'error', message };
}

/** The one sentence a recorded decision earns. It says what approval did not do. */
export function decisionDoneMessage(decision: 'approved' | 'rejected', locale: ReviewLocale): string {
  const ar = locale === 'ar';
  if (decision === 'approved') {
    return ar
      ? 'تم اعتماد العذر وتسجيله باسمك. سجل الحضور ما اتغيرش: الغياب بيفضل زي ما المدرب سجله، والتقارير اللي بتحسب الأعذار المعتمدة بتقرا من جدول الأعذار. تنبيه ولي الأمر اتسجل في قائمة الإرسال، لكن الإيميل لسه مش بيتبعت: إعدادات الإيميل على السيرفر مش مكتملة.'
      : 'The excuse is approved and recorded in your name. The attendance record did not change: the absence stays as the trainer recorded it, and reports that count approved excuses read the excuse table. The guardian notification is queued, but the email is not going out yet: the email settings on the server are not complete.';
  }
  return ar
    ? 'تم رفض العذر وتسجيل القرار باسمك. سجل الحضور ما اتغيرش، وولي الأمر يشوف الحالة من غير ملاحظتك الداخلية.'
    : 'The excuse is rejected and the decision recorded in your name. The attendance record did not change, and the guardian sees the status without your internal note.';
}

/** Said once, at the top of the queue, so nobody reads a queued notification as
 *  a sent one. The outbox row is real; the send path on hosted is not configured
 *  yet (2026-12-23: the four SMTP settings are not in the project secrets), and
 *  the screen must not imply otherwise.
 *
 *  The wording is deliberately general: no variable names and no provider name,
 *  because it has to stay true when the provider or the names change again.
 *  tests/unit/absenceExcuseReview.test.ts holds that. */
export function notificationDeliveryNotice(locale: ReviewLocale): string {
  return locale === 'ar'
    ? 'تنبيهات أولياء الأمور بتتسجل في قائمة الإرسال، لكن الإيميل لسه مش بيتبعت: إعدادات الإيميل على السيرفر مش مكتملة. القرارات بتتحفظ عادي، والتنبيهات مستنية لحد ما مسؤول يكمل الإعدادات.'
    : 'Guardian notifications are being queued, but email is not going out yet: the email settings on the server are not complete. Decisions are saved as usual, and the notifications wait until an administrator finishes them.';
}
