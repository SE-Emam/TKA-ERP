/**
 * The absence-excuse form's rules and its answers (item 1b, 2026-12-21).
 *
 * Pure module: no Supabase, no React and no imports at all, so the rules are
 * tested directly. The caller passes in how a message is marked as final for
 * the shared error panel (the data module passes `humanMessage`), which keeps
 * that wiring visible at the call site.
 *
 * The rule this file exists to keep: a request that was not stored is never
 * reported as sent. The one state that looks like success - `submitted` - is
 * only reached when the database returned an id.
 */

export const EXCUSE_MIN_LENGTH = 10;
export const EXCUSE_MAX_LENGTH = 600;

export type ExcuseLocale = 'ar' | 'en';
export type MarkMessage = (message: string) => string;

const identity: MarkMessage = (message) => message;

/** The reason as it will be stored: trimmed, with length bounds enforced. */
export function normalizeExcuseReason(raw: string): string {
  return (raw ?? '').trim();
}

/**
 * The message for a reason the form cannot submit, or null when it can.
 * The database enforces the same bounds; this is the sentence the guardian
 * reads before the request ever leaves the page.
 */
export function validateExcuseReason(raw: string, locale: ExcuseLocale): string | null {
  const reason = normalizeExcuseReason(raw);
  if (reason.length < EXCUSE_MIN_LENGTH) {
    return locale === 'ar'
      ? `اكتب سبب الغياب في ${EXCUSE_MIN_LENGTH} حرف على الأقل.`
      : `Write at least ${EXCUSE_MIN_LENGTH} characters for the reason.`;
  }
  if (reason.length > EXCUSE_MAX_LENGTH) {
    return locale === 'ar'
      ? `سبب الغياب أطول من ${EXCUSE_MAX_LENGTH} حرف. اختصره شوية.`
      : `The reason is longer than ${EXCUSE_MAX_LENGTH} characters. Please shorten it.`;
  }
  return null;
}

export type ExcuseSubmitState = 'submitted' | 'unavailable' | 'error';

export interface ExcuseSubmitResult {
  state: ExcuseSubmitState;
  /** Present on `unavailable` and `error`; written for a person. */
  message: string | null;
}

/**
 * True when the function itself is absent: the migration that creates it has
 * not been applied to this project yet. Mirrors the check in
 * guardianAttendanceMapping.ts; both modules stay importless so each can be
 * tested on its own.
 */
export function isMissingExcuseFunction(error: unknown): boolean {
  if (!error) return false;
  const code = String((error as { code?: unknown }).code ?? '');
  if (code === 'PGRST202') return true;
  const message = String((error as { message?: unknown }).message ?? error).toLowerCase();
  return (
    message.includes('could not find the function') ||
    message.includes('function public.submit_absence_excuse') ||
    (message.includes('does not exist') && message.includes('submit_absence_excuse'))
  );
}

function codeMessage(code: string, locale: ExcuseLocale): string | null {
  const ar = locale === 'ar';
  switch (code) {
    case 'reason_length':
      return ar
        ? `سبب العذر لازم يكون بين ${EXCUSE_MIN_LENGTH} و${EXCUSE_MAX_LENGTH} حرف.`
        : `The reason must be between ${EXCUSE_MIN_LENGTH} and ${EXCUSE_MAX_LENGTH} characters.`;
    case 'not_linked':
    case 'not_authorized':
      return ar
        ? 'حسابك مش مرتبط بالطالب المطلوب، فمفيش عذر يتقدم من هنا.'
        : 'This account is not linked to that student, so no excuse can be submitted here.';
    case 'not_absent':
      return ar
        ? 'الجلسة دي مسجلة حضور، فمفيش غياب يتعمل له عذر.'
        : 'This session is recorded as attended, so there is no absence to excuse.';
    case 'already_excused':
      return ar
        ? 'الجلسة دي مسجلة معتذر بالفعل، ومش محتاجة عذر جديد.'
        : 'This session is already recorded as excused, so it needs no new request.';
    case 'lesson_cancelled':
      return ar ? 'الجلسة دي ملغاة، فمفيش عذر عليها.' : 'This session was cancelled, so there is no absence to excuse.';
    case 'excuse_already_submitted':
      return ar
        ? 'فيه طلب عذر مفتوح بالفعل للجلسة دي، ومستني المراجعة.'
        : 'An excuse request for this session is already open and waiting for review.';
    case 'attendance_not_found':
      return ar
        ? 'الجلسة المطلوبة مش موجودة في سجل الطالب.'
        : 'That session is not in the student record.';
    case 'not_authenticated':
      return ar ? 'يرجى تسجيل الدخول للمتابعة.' : 'Please sign in to continue.';
    default:
      return null;
  }
}

function unavailableMessage(locale: ExcuseLocale): string {
  return locale === 'ar'
    ? 'خدمة الأعذار لسه مش مفعّلة، والطلب ما اتحفظش. لحد ما تتفعّل، ابعت العذر للأكاديمية عبر القنوات المنشورة.'
    : 'The excuse service is not switched on yet, so nothing was saved. Until it is, send the excuse to the academy through the published channels.';
}

/**
 * Decides the outcome of one submission. `submitted` requires an id back from
 * the database: no id, no success.
 */
export function classifyExcuseSubmit(input: {
  data: unknown;
  error: unknown;
  locale: ExcuseLocale;
  mark?: MarkMessage;
}): ExcuseSubmitResult {
  const { data, error, locale } = input;
  const mark = input.mark ?? identity;

  if (error) {
    if (isMissingExcuseFunction(error)) {
      return { state: 'unavailable', message: mark(unavailableMessage(locale)) };
    }
    const code = String((error as { code?: unknown }).code ?? '');
    const message = String((error as { message?: unknown }).message ?? error);
    const known =
      codeMessage(code, locale) ??
      // Postgres puts the raised text in the message, sometimes prefixed.
      codeMessage(message.split(':').pop()?.trim() ?? '', locale) ??
      codeMessage(message.trim(), locale);
    if (known) return { state: 'error', message: mark(known) };
    // Anything else keeps its own text so the panel can translate it.
    return { state: 'error', message };
  }

  if (typeof data !== 'string' || data.length === 0) {
    // The function returns the new id. No id means nothing was stored, whatever
    // the transport said.
    return {
      state: 'error',
      message: mark(
        locale === 'ar'
          ? 'الطلب ما اتحفظش. جرّب تاني، ولو المشكلة استمرت كلّم الأكاديمية.'
          : 'The request was not saved. Try again, and contact the academy if it keeps failing.',
      ),
    };
  }

  return { state: 'submitted', message: null };
}

/** The one sentence a stored request earns. No review time is promised. */
export function excuseSubmittedMessage(locale: ExcuseLocale): string {
  return locale === 'ar'
    ? 'تم حفظ طلب العذر، ومستني اعتماد المشرف الأكاديمي. مش بيتحسب رسميًا قبل الاعتماد.'
    : 'The excuse request is saved and waiting for the academic supervisor’s approval. It does not count officially before that approval.';
}

/** Reads the status the guardian is shown for one stored request. */
export function excuseStatusLabel(status: string, locale: ExcuseLocale): string | null {
  const ar = locale === 'ar';
  switch (status) {
    case 'submitted':
      return ar ? 'قيد المراجعة' : 'Under review';
    case 'approved':
      return ar ? 'معتمد' : 'Approved';
    case 'rejected':
      return ar ? 'مرفوض' : 'Rejected';
    default:
      // An unknown status is not translated into a plausible one.
      return null;
  }
}
