/**
 * The network half of the additional-link request (decision 10).
 *
 * The rules and the wording live in guardianLinkRequestForm.ts, which has no
 * imports and is tested on its own; this file only makes the two calls.
 */
import { supabase } from '../../lib/supabase/client';
import { humanMessage } from '../../lib/humanMessage';
import {
  classifyLinkRequestSubmit,
  classifyLinkRequests,
  validateLinkReference,
  type LinkRequestLocale,
  type LinkRequestResult,
  type LinkRequestsRead,
} from './guardianLinkRequestForm';

export type { GuardianLinkRequestRow, LinkRequestLocale, LinkRequestsRead } from './guardianLinkRequestForm';

function notConfigured(locale: LinkRequestLocale): string {
  return locale === 'ar' ? 'الاتصال بالخدمة غير مهيأ في هذه النسخة.' : 'The service connection is not configured in this build.';
}

export async function readOwnLinkRequests(locale: LinkRequestLocale): Promise<LinkRequestsRead> {
  if (!supabase) {
    return { state: 'error', rows: [], message: humanMessage(notConfigured(locale)) };
  }
  const { data, error } = await supabase.rpc('guardian_link_requests_own');
  return classifyLinkRequests({ data, error, locale, mark: humanMessage });
}

export async function requestAdditionalLink(input: {
  reference: string;
  locale: LinkRequestLocale;
}): Promise<LinkRequestResult> {
  const invalid = validateLinkReference(input.reference, input.locale);
  if (invalid) return { state: 'error', message: humanMessage(invalid) };
  if (!supabase) {
    return { state: 'error', message: humanMessage(notConfigured(input.locale)) };
  }
  const { data, error } = await supabase.rpc('request_additional_guardian_link', {
    p_student_reference: input.reference.trim(),
  });
  return classifyLinkRequestSubmit({ data, error, locale: input.locale, mark: humanMessage });
}
