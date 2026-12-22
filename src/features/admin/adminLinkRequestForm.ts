/**
 * The administrator's side of an additional guardian link (decision 10, on
 * since 2026-12-22).
 *
 * Pure module: no Supabase, no React and no imports, so the queue states and
 * the decision wording are tested directly. The caller passes how a message is
 * marked final for the shared error panel.
 */

export type AdminLinkLocale = 'ar' | 'en';

export interface AdminLinkRequestRow {
  id: string;
  guardianName: string;
  reference: string;
  status: string;
  statusLabel: string | null;
  requestedAt: string;
  decidedAt: string | null;
  note: string | null;
}

export type AdminQueueState = 'ready' | 'empty' | 'unavailable' | 'error';

export interface AdminQueueRead {
  state: AdminQueueState;
  rows: AdminLinkRequestRow[];
  message: string | null;
}

export function adminLinkStatusLabel(status: string, locale: AdminLinkLocale): string | null {
  const ar = locale === 'ar';
  switch (status) {
    case 'pending':
      return ar ? 'بانتظار القرار' : 'Waiting for a decision';
    case 'approved':
      return ar ? 'تم الربط' : 'Linked';
    case 'rejected':
      return ar ? 'مرفوض' : 'Rejected';
    case 'withdrawn':
      return ar ? 'مسحوب' : 'Withdrawn';
    default:
      return null;
  }
}

function isMissingFunction(error: unknown): boolean {
  if (!error) return false;
  const code = String((error as { code?: unknown }).code ?? '');
  if (code === 'PGRST202') return true;
  const message = String((error as { message?: unknown }).message ?? error).toLowerCase();
  return message.includes('could not find the function');
}

export function classifyAdminQueue(input: {
  data: unknown;
  error: unknown;
  locale: AdminLinkLocale;
  mark?: (message: string) => string;
}): AdminQueueRead {
  const { data, error, locale } = input;
  const mark = input.mark ?? ((message: string) => message);

  if (error) {
    if (isMissingFunction(error)) {
      return {
        state: 'unavailable',
        rows: [],
        message: mark(
          locale === 'ar'
            ? 'طابور طلبات الربط لسه مش مفعّل على الخادم. مش معناها إن مفيش طلبات.'
            : 'The link-request queue is not switched on for this project yet. That is not a statement that nothing is waiting.',
        ),
      };
    }
    return { state: 'error', rows: [], message: String((error as { message?: unknown }).message ?? error) };
  }

  const rows = (Array.isArray(data) ? data : [])
    .map((raw): AdminLinkRequestRow | null => {
      if (!raw || typeof raw !== 'object') return null;
      const record = raw as Record<string, unknown>;
      const id = typeof record.request_id === 'string' ? record.request_id : '';
      if (!id) return null;
      const status = typeof record.status === 'string' ? record.status : '';
      return {
        id,
        guardianName: typeof record.guardian_name === 'string' ? record.guardian_name : '',
        reference: typeof record.student_reference === 'string' ? record.student_reference : '',
        status,
        statusLabel: adminLinkStatusLabel(status, locale),
        requestedAt: typeof record.requested_at === 'string' ? record.requested_at : '',
        decidedAt: typeof record.decided_at === 'string' ? record.decided_at : null,
        note: typeof record.note === 'string' ? record.note : null,
      };
    })
    .filter((row): row is AdminLinkRequestRow => row !== null);

  return {
    state: rows.length === 0 ? 'empty' : 'ready',
    rows,
    message:
      rows.length === 0
        ? mark(
            locale === 'ar'
              ? 'مفيش طلبات ربط في الحالة دي.'
              : 'No link requests in this state.',
          )
        : null,
  };
}

export interface AdminDecisionResult {
  state: 'done' | 'error';
  message: string | null;
}

function decisionCodeMessage(code: string, locale: AdminLinkLocale): string | null {
  const ar = locale === 'ar';
  switch (code) {
    case 'request_not_pending':
      return ar ? 'الطلب ده اتقرر خلاص.' : 'This request has already been decided.';
    case 'student_required':
      return ar ? 'لازم تحدد الطالب قبل الاعتماد.' : 'Choose the student before approving.';
    case 'student_not_found':
      return ar ? 'الطالب المحدد مش موجود.' : 'That student does not exist.';
    case 'invalid_student':
      return ar ? 'الطالب المحدد غير صالح للربط.' : 'That student cannot be linked here.';
    case 'not_authorized':
      return ar ? 'القرار متاح للإدارة فقط.' : 'Decisions are for the administrator only.';
    case 'additional_link_policy_not_approved':
      return ar ? 'طلب الربط الإضافي مش مفعّل حاليًا.' : 'Additional-link requests are not enabled right now.';
    default:
      return null;
  }
}

export function classifyAdminDecision(input: {
  error: unknown;
  locale: AdminLinkLocale;
  mark?: (message: string) => string;
}): AdminDecisionResult {
  const { error, locale } = input;
  const mark = input.mark ?? ((message: string) => message);
  if (!error) return { state: 'done', message: null };
  if (isMissingFunction(error)) {
    return {
      state: 'error',
      message: mark(
        locale === 'ar' ? 'خدمة الربط لسه مش مفعّلة، والقرار ما اتسجلش.' : 'The link service is not switched on yet, so nothing was recorded.',
      ),
    };
  }
  const message = String((error as { message?: unknown }).message ?? error);
  const known =
    decisionCodeMessage(message.split(':').pop()?.trim() ?? '', locale) ?? decisionCodeMessage(message.trim(), locale);
  if (known) return { state: 'error', message: mark(known) };
  return { state: 'error', message };
}

export function adminDecisionDoneMessage(decision: 'approved' | 'rejected', locale: AdminLinkLocale): string {
  const ar = locale === 'ar';
  if (decision === 'approved') {
    return ar
      ? 'تم اعتماد الطلب وإنشاء الربط، والخطوة متسجلة في سجل التدقيق. ولي الأمر يقدر يشوف الطالب من دلوقتي.'
      : 'The request is approved, the link is created and the step is in the audit log. The guardian can see the student now.';
  }
  return ar
    ? 'تم رفض الطلب وتسجيل القرار في سجل التدقيق، ومفيش ربط اتعمل.'
    : 'The request is rejected and the decision is in the audit log; no link was created.';
}

