/**
 * Error Humanization Map for Supabase, Postgres, RLS, and Network Errors.
 * Translates technical error payloads into clear, user-friendly localized messages.
 *
 * The language follows the interface that is currently open: the locale
 * provider publishes it, and an explicit argument still wins.
 */
import { getActiveLocale } from '../i18n/activeLocale';

/**
 * Messages this function has already produced. A message that was humanized
 * once must survive a second pass unchanged: components often hand over a
 * friendly message that a presentation layer then passes through here again,
 * and without this the second pass would replace it with a generic fallback.
 */
const humanized = new Set<string>();

export function humanizeErrorMessage(error: unknown, locale: string = getActiveLocale()): string {
  if (!error) return '';
  const rawMsg = typeof error === 'string' ? error : (error as any)?.message || String(error);
  if (humanized.has(rawMsg)) return rawMsg;
  const isAr = locale !== 'en';
  const lower = rawMsg.toLowerCase();

  // 1. RLS policies and Permission Denied
  const register = (message: string) => {
    humanized.add(message);
    return message;
  };

  if (
    lower.includes('violates row-level security policy') ||
    lower.includes('row-level security') ||
    lower.includes('permission denied') ||
    lower.includes('not authorized') ||
    lower.includes('not_authorized') ||
    lower.includes('forbidden') ||
    lower.includes('unauthori' + 'zed') ||
    (error as any)?.code === '42501'
  ) {
    return register(
      isAr
        ? 'غير مصرح بتنفيذ هذا الإجراء من حسابك.'
        : 'Access restricted: you do not have permission to perform this action.',
    );
  }

  // 2. JWT and Auth Sessions
  if (
    lower.includes('jwt expired') ||
    lower.includes('token is expired') ||
    lower.includes('session expired') ||
    lower.includes('refresh_token_not_found')
  ) {
    return register(
      isAr
        ? 'انتهت الجلسة، يرجى تسجيل الدخول مجدداً.'
        : 'Your session has expired. Please sign in again.',
    );
  }

  if (
    lower.includes('not authenticated') ||
    lower.includes('auth session missing') ||
    lower.includes('invalid claim')
  ) {
    return register(
      isAr
        ? 'يرجى تسجيل الدخول للمتابعة.'
        : 'Please sign in to continue.',
    );
  }

  // 3. Login Credentials
  if (
    lower.includes('invalid login credentials') ||
    lower.includes('invalid grant') ||
    lower.includes('email not confirmed')
  ) {
    return register(
      isAr
        ? 'بيانات تسجيل الدخول غير صحيحة، يرجى التحقق من البريد وكلمة المرور.'
        : 'Invalid credentials. Please verify your email and password.',
    );
  }

  // 4. Unique / Duplicate Constraints
  if (
    lower.includes('duplicate key') ||
    lower.includes('unique constraint') ||
    (error as any)?.code === '23505'
  ) {
    return register(
      isAr
        ? 'هذا السجل مسجل مسبقاً في النظام.'
        : 'This record already exists in the system.',
    );
  }

  // 5. Foreign Key / Reference Constraints
  if (
    lower.includes('violates foreign key constraint') ||
    lower.includes('foreign key constraint') ||
    (error as any)?.code === '23503'
  ) {
    return register(
      isAr
        ? 'البيانات المرتبطة غير متوفرة أو تم تعديلها.'
        : 'Referenced data is not available or has changed.',
    );
  }

  // 6. Not-Null Constraints
  if (
    lower.includes('violates not-null constraint') ||
    lower.includes('null value in column') ||
    (error as any)?.code === '23502'
  ) {
    return register(
      isAr
        ? 'يرجى استكمال جميع الحقول المطلوبة قبل المتابعة.'
        : 'Please fill in all required fields before proceeding.',
    );
  }

  // 7. Network and Connection Failures
  if (
    lower.includes('failed to fetch') ||
    lower.includes('network error') ||
    lower.includes('networkerror') ||
    lower.includes('load failed')
  ) {
    return register(
      isAr
        ? 'تعذر الاتصال بالخادم، يرجى التحقق من اتصال الإنترنت والمحاولة لاحقاً.'
        : 'Could not connect to the server. Please check your internet connection.',
    );
  }

  // 8. If message already contains Arabic characters, return as is
  const arabicRegex = /[\u0600-\u06FF]/;
  if (arabicRegex.test(rawMsg)) {
    humanized.add(rawMsg);
    return rawMsg;
  }

  // 9. Default friendly fallback
  return register(
    isAr
      ? 'تعذر إكمال العملية، يرجى المحاولة لاحقاً.'
      : 'Unable to complete the operation. Please try again later.',
  );
}
