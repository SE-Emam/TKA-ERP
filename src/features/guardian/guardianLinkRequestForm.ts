/**
 * The additional-link request's rules (decision 10, on since 2026-12-22).
 *
 * Pure module: no Supabase, no React and no imports, so the states and the
 * wording are tested directly. The caller passes how a message is marked final
 * for the shared error panel.
 */
export type LinkRequestLocale = 'ar' | 'en';
export type MarkMessage = (message: string) => string;

export interface GuardianLinkRequestRow {
  id: string;
  reference: string;
  status: string;
  statusLabel: string | null;
  requestedAt: string;
  decidedAt: string | null;
}

export type LinkRequestsState = 'ready' | 'empty' | 'unavailable' | 'error';

export interface LinkRequestsRead {
  state: LinkRequestsState;
  rows: GuardianLinkRequestRow[];
  message: string | null;
}

export interface LinkRequestResult {
  state: 'submitted' | 'error';
  message: string | null;
}

export function linkRequestStatusLabel(status: string, locale: LinkRequestLocale): string | null {
  const ar = locale === 'ar';
  switch (status) {
    case 'pending':
      return ar ? 'قيد المراجعة' : 'Under review';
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

export function isMissingLinkRequestFunction(error: unknown): boolean {
  if (!error) return false;
  const code = String((error as { code?: unknown }).code ?? '');
  if (code === 'PGRST202') return true;
  const message = String((error as { message?: unknown }).message ?? error).toLowerCase();
  return (
    message.includes('could not find the function') ||
    (message.includes('does not exist') &&
      (message.includes('request_additional_guardian_link') ||
        message.includes('guardian_link_requests_own')))
  );
}

function mapRow(raw: unknown, locale: LinkRequestLocale): GuardianLinkRequestRow | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const id = typeof record.request_id === 'string' ? record.request_id : '';
  if (!id) return null;
  const status = typeof record.status === 'string' ? record.status : '';
  return {
    id,
    reference: typeof record.student_reference === 'string' ? record.student_reference : '',
    status,
    statusLabel: linkRequestStatusLabel(status, locale),
    requestedAt: typeof record.requested_at === 'string' ? record.requested_at : '',
    decidedAt: typeof record.decided_at === 'string' ? record.decided_at : null,
  };
}

export function classifyLinkRequests(input: {
  data: unknown;
  error: unknown;
  locale: LinkRequestLocale;
  mark?: MarkMessage;
}): LinkRequestsRead {
  const { data, error, locale } = input;
  const mark = input.mark ?? ((message: string) => message);

  if (error) {
    if (isMissingLinkRequestFunction(error)) {
      return {
        state: 'unavailable',
        rows: [],
        message: mark(
          locale === 'ar'
            ? 'طلب ربط طالب إضافي لسه مش مفعّل على الخادم. مش معناها إن مفيش طلبات محفوظة.'
            : 'Requesting an additional student link is not switched on for this project yet. That is not a statement that no request is stored.',
        ),
      };
    }
    return { state: 'error', rows: [], message: String((error as { message?: unknown }).message ?? error) };
  }

  const rows = (Array.isArray(data) ? data : [])
    .map((row) => mapRow(row, locale))
    .filter((row): row is GuardianLinkRequestRow => row !== null);

  return {
    state: rows.length === 0 ? 'empty' : 'ready',
    rows,
    message:
      rows.length === 0
        ? mark(
            locale === 'ar'
              ? 'مفيش طلبات ربط إضافية مقدمة من حسابك.'
              : 'No additional-link requests have been made from this account.',
          )
        : null,
  };
}

/** The reference the form accepts, or the sentence explaining why not. */
export function validateLinkReference(raw: string, locale: LinkRequestLocale): string | null {
  const reference = (raw ?? '').trim();
  if (reference.length < 3) {
    return locale === 'ar'
      ? 'اكتب اسم الطالب أو كود TKA-STU على الأقل.'
      : 'Write at least the student’s name or their TKA-STU code.';
  }
  if (reference.length > 120) {
    return locale === 'ar' ? 'الوصف أطول من 120 حرف. اختصره.' : 'The reference is longer than 120 characters.';
  }
  return null;
}

function codeMessage(code: string, locale: LinkRequestLocale): string | null {
  const ar = locale === 'ar';
  switch (code) {
    case 'request_already_pending':
      return ar
        ? 'عندك طلب ربط مستني المراجعة بالفعل. استنى قرار الإدارة.'
        : 'You already have a request waiting for review.';
    case 'reference_length':
      return ar ? 'الوصف قصير أو طويل زيادة.' : 'The reference is too short or too long.';
    case 'not_authorized':
      return ar ? 'الطلب متاح لحساب ولي أمر فقط.' : 'Requests are for guardian accounts only.';
    case 'additional_link_policy_not_approved':
      return ar ? 'طلب ربط طالب إضافي مش مفعّل حاليًا.' : 'Requesting an additional student link is not enabled right now.';
    case 'not_authenticated':
      return ar ? 'يرجى تسجيل الدخول للمتابعة.' : 'Please sign in to continue.';
    default:
      return null;
  }
}

export function classifyLinkRequestSubmit(input: {
  data: unknown;
  error: unknown;
  locale: LinkRequestLocale;
  mark?: MarkMessage;
}): LinkRequestResult {
  const { data, error, locale } = input;
  const mark = input.mark ?? ((message: string) => message);

  if (!error && typeof data === 'string' && data.length > 0) {
    return { state: 'submitted', message: null };
  }

  if (error) {
    if (isMissingLinkRequestFunction(error)) {
      return {
        state: 'error',
        message: mark(
          locale === 'ar'
            ? 'خدمة طلب الربط لسه مش مفعّلة، والطلب ما اتحفظش.'
            : 'The link-request service is not switched on yet, so nothing was saved.',
        ),
      };
    }
    const message = String((error as { message?: unknown }).message ?? error);
    const known = codeMessage(message.split(':').pop()?.trim() ?? '', locale) ?? codeMessage(message.trim(), locale);
    if (known) return { state: 'error', message: mark(known) };
    return { state: 'error', message };
  }

  return {
    state: 'error',
    message: mark(locale === 'ar' ? 'الطلب ما اتحفظش. جرّب تاني.' : 'The request was not saved. Try again.'),
  };
}

/** The one sentence a stored request earns. */
export function linkRequestSubmittedMessage(locale: LinkRequestLocale): string {
  return locale === 'ar'
    ? 'تم إرسال الطلب للإدارة، ومستني قرارها. الربط مش بيتعمل تلقائيًا.'
    : 'The request is with the administrator and waits for their decision. No link is created automatically.';
}
