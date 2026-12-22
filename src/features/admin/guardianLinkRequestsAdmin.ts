/**
 * The network half of the administrator's additional-link queue (decision 10).
 *
 * The states and the wording live in adminLinkRequestForm.ts, which has no
 * imports and is tested on its own; this file only makes the calls.
 */
import { supabase } from '../../lib/supabase/client';
import { humanMessage } from '../../lib/humanMessage';
import {
  classifyAdminDecision,
  classifyAdminQueue,
  type AdminLinkLocale,
  type AdminDecisionResult,
  type AdminQueueRead,
} from './adminLinkRequestForm';

export type {
  AdminLinkRequestRow,
  AdminLinkLocale,
  AdminQueueRead,
  AdminDecisionResult,
} from './adminLinkRequestForm';

export async function readLinkRequestQueue(
  status: 'pending' | 'all',
  locale: AdminLinkLocale,
): Promise<AdminQueueRead> {
  if (!supabase) {
    return {
      state: 'error',
      rows: [],
      message: humanMessage(
        locale === 'ar' ? 'الاتصال بالخدمة غير مهيأ في هذه النسخة.' : 'The service connection is not configured in this build.',
      ),
    };
  }
  const { data, error } = await supabase.rpc('admin_guardian_link_requests', { p_status: status });
  return classifyAdminQueue({ data, error, locale, mark: humanMessage });
}

export async function resolveStudentCode(code: string, locale: AdminLinkLocale): Promise<{ id: string | null; message: string | null }> {
  if (!supabase) {
    return { id: null, message: humanMessage(locale === 'ar' ? 'الاتصال غير مهيأ.' : 'The connection is not configured.') };
  }
  const { data, error } = await supabase.rpc('admin_resolve_student_code', { p_code: code });
  if (error) {
    return { id: null, message: String((error as { message?: unknown }).message ?? error) };
  }
  if (typeof data !== 'string') {
    return {
      id: null,
      message: humanMessage(
        locale === 'ar'
          ? 'مفيش طالب مطابق للكود ده، أو الكود مش فريد. راجع الكود من خطاب الأكاديمية.'
          : 'No student matches that code, or the code is not unique. Check it against the academy letter.',
      ),
    };
  }
  return { id: data, message: null };
}

export async function decideLinkRequest(input: {
  requestId: string;
  studentId: string | null;
  decision: 'approved' | 'rejected';
  note: string;
  locale: AdminLinkLocale;
}): Promise<AdminDecisionResult> {
  if (!supabase) {
    return {
      state: 'error',
      message: humanMessage(input.locale === 'ar' ? 'الاتصال غير مهيأ.' : 'The connection is not configured.'),
    };
  }
  const { error } = await supabase.rpc('approve_guardian_link_request', {
    p_request_id: input.requestId,
    p_student_id: input.studentId,
    p_decision: input.decision,
    p_note: input.note.trim() ? input.note.trim() : null,
  });
  return classifyAdminDecision({ error, locale: input.locale, mark: humanMessage });
}
