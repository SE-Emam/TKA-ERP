/**
 * The absence-excuse review service (owner decisions 1-3, 2026-12-22).
 *
 * Two calls: the scoped queue and the decision. Both are checked again in the
 * database - the screen never decides who may review.
 */
import { supabase } from '../../lib/supabase/client';
import { humanMessage } from '../../lib/humanMessage';
import {
  classifyDecision,
  classifyQueueRead,
  type DecisionResult,
  type QueueRead,
  type ReviewLocale,
} from './absenceExcuseReview';

function notConfiguredMessage(locale: ReviewLocale): string {
  return locale === 'ar'
    ? 'الاتصال بالخدمة غير مهيأ في هذه النسخة، فمفيش قراءة ولا قرار.'
    : 'The service connection is not configured in this build, so nothing can be read or decided.';
}

export async function readExcuseQueue(status: 'submitted' | 'all', locale: ReviewLocale): Promise<QueueRead> {
  if (!supabase) {
    return { state: 'error', rows: [], message: humanMessage(notConfiguredMessage(locale)) };
  }
  const { data, error } = await supabase.rpc('supervisor_absence_excuses', { p_status: status });
  return classifyQueueRead({ data, error, locale, mark: humanMessage });
}

export async function decideExcuse(input: {
  excuseId: string;
  decision: 'approved' | 'rejected';
  note: string;
  locale: ReviewLocale;
}): Promise<DecisionResult> {
  if (!supabase) {
    return { state: 'error', message: humanMessage(notConfiguredMessage(input.locale)) };
  }
  const { error } = await supabase.rpc('review_absence_excuse', {
    p_excuse_id: input.excuseId,
    p_decision: input.decision,
    p_note: input.note.trim() ? input.note.trim() : null,
  });
  return classifyDecision({ error, locale: input.locale, mark: humanMessage });
}
