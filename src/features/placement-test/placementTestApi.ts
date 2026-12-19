// The browser side of the placement test.
//
// One edge function, four actions. The page never holds an answer key: it gets a
// prompt, four options and, for a reading item, the text. Scoring, position and
// timing all live on the server, so a reload cannot restart the clock and a
// question cannot be revisited.
import { supabase } from '../../lib/supabase/client';

export type Band = 'A1' | 'A2' | 'B1' | 'B2';
export type AchievedBand = Band | 'pre-a1';
export type Section = 'grammar' | 'vocabulary' | 'reading';

export interface ServedItem {
  id: string;
  section: Section;
  prompt: string;
  options: string[];
  text?: { id: string; title: string; body: string };
}

export interface Question {
  position: number;
  total: number;
  seconds: number;
  item: ServedItem;
}

export interface ComponentScore {
  section: Section;
  correct: number;
  served: number;
  percent: number;
}

export interface BandScore {
  band: Band;
  correct: number;
  served: number;
  percent: number;
  achieved: boolean;
}

export interface TestResult {
  scorePercent: number;
  achieved: AchievedBand;
  startLevel: 1 | 2 | 3 | 4 | null;
  certificateEligible: boolean;
  registrationOffered: boolean;
  components: ComponentScore[];
  bands: BandScore[];
}

export type ApiFailureReason = 'unavailable' | 'refused' | 'throttled' | 'notfound' | 'network';
export type ApiResult<T> = { ok: true; value: T } | { ok: false; reason: ApiFailureReason };

export interface StartValues {
  name: string;
  phone: string;
  email: string;
  age: number;
  locale: 'ar' | 'en';
}

export type AnswerOutcome =
  | { kind: 'question'; question: Question }
  | { kind: 'result'; result: TestResult; certificateCode: string | null };

export const MIN_AGE = 7;
export const MAX_AGE = 18;
export const PASS_MARK_PERCENT = 60;

/** The four levels the Tech English page already publishes. */
export const LEVEL_NAMES: Record<Band, { ar: string; en: string }> = {
  A1: { ar: 'المستوى الأول — Tech English Starter', en: 'Level 1 — Tech English Starter' },
  A2: { ar: 'المستوى الثاني — Tech Explorer', en: 'Level 2 — Tech Explorer' },
  B1: { ar: 'المستوى الثالث — Future Tech Communicator', en: 'Level 3 — Future Tech Communicator' },
  B2: { ar: 'المستوى الرابع — Tech Professional', en: 'Level 4 — Tech Professional' },
};

export const SECTION_NAMES: Record<Section, { ar: string; en: string }> = {
  grammar: { ar: 'القواعد', en: 'Grammar' },
  vocabulary: { ar: 'المفردات التقنية', en: 'Technical vocabulary' },
  reading: { ar: 'القراءة', en: 'Reading' },
};

function failureFrom(error: { message?: string; context?: { status?: number } } | null): ApiFailureReason {
  const status = error?.context?.status;
  if (status === 429) return 'throttled';
  if (status === 404) return 'notfound';
  if (status === 400 || status === 409) return 'refused';
  if (status === 503) return 'unavailable';
  return 'network';
}

async function call<T>(body: Record<string, unknown>): Promise<ApiResult<T>> {
  if (!supabase) return { ok: false, reason: 'unavailable' };
  try {
    const { data, error } = await supabase.functions.invoke('placement-test', { body });
    if (error) return { ok: false, reason: failureFrom(error) };
    if (!data || typeof data !== 'object') return { ok: false, reason: 'unavailable' };
    return { ok: true, value: data as T };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

interface RawQuestion {
  position: number;
  total: number;
  seconds: number;
  item: ServedItem;
}

function toQuestion(raw: RawQuestion): Question {
  return {
    position: raw.position,
    total: raw.total,
    seconds: raw.seconds,
    item: {
      id: raw.item.id,
      section: raw.item.section,
      prompt: raw.item.prompt,
      options: [...raw.item.options],
      text: raw.item.text,
    },
  };
}

export async function startTest(values: StartValues): Promise<ApiResult<{ attemptId: string; question: Question }>> {
  const response = await call<{ attempt_id: string } & RawQuestion>({
    action: 'start',
    name: values.name,
    phone: values.phone,
    email: values.email,
    age: values.age,
    locale: values.locale,
    consent: true,
  });
  if (!response.ok) return response;
  const raw = response.value;
  if (typeof raw.attempt_id !== 'string' || !raw.item) return { ok: false, reason: 'unavailable' };
  return { ok: true, value: { attemptId: raw.attempt_id, question: toQuestion(raw) } };
}

export async function submitAnswer(input: {
  attemptId: string;
  position: number;
  itemId: string;
  chosen: number | null;
  elapsedMs: number;
}): Promise<ApiResult<AnswerOutcome>> {
  const response = await call<
    | ({ done?: false } & RawQuestion)
    | { done: true; result: TestResult; certificate_code: string | null }
  >({
    action: 'answer',
    attempt_id: input.attemptId,
    position: input.position,
    item_id: input.itemId,
    chosen: input.chosen,
    elapsed_ms: Math.round(input.elapsedMs),
  });
  if (!response.ok) return response;
  const raw = response.value;
  if ('done' in raw && raw.done) {
    return { ok: true, value: { kind: 'result', result: raw.result, certificateCode: raw.certificate_code } };
  }
  if (!raw.item) return { ok: false, reason: 'unavailable' };
  return { ok: true, value: { kind: 'question', question: toQuestion(raw as RawQuestion) } };
}

export async function fetchResult(
  attemptId: string,
): Promise<ApiResult<{ result: TestResult; certificateCode: string | null }>> {
  const response = await call<{ result: TestResult; certificate_code: string | null }>({
    action: 'result',
    attempt_id: attemptId,
  });
  if (!response.ok) return response;
  return { ok: true, value: { result: response.value.result, certificateCode: response.value.certificate_code } };
}

export interface CertificateRecord {
  code: string;
  name: string;
  level: Band;
  issuedAt: string;
  expiresAt: string;
}

export async function fetchCertificate(code: string): Promise<ApiResult<CertificateRecord | null>> {
  const response = await call<
    | { valid: false }
    | { valid: true; code: string; name: string; level: Band; issued_at: string; expires_at: string }
  >({ action: 'certificate', code });
  if (!response.ok) return response;
  const raw = response.value;
  if (!raw.valid) return { ok: true, value: null };
  return {
    ok: true,
    value: {
      code: raw.code,
      name: raw.name,
      level: raw.level,
      issuedAt: raw.issued_at,
      expiresAt: raw.expires_at,
    },
  };
}

// ---------------------------------------------------------------------------
// Form checks. The server checks the same rules again; this only stops an
// obvious mistake before the visitor waits for a round trip.
// ---------------------------------------------------------------------------

export function nameIsTriple(value: string): boolean {
  const words = value.trim().split(/\s+/).filter(Boolean);
  return words.length >= 3 && words.every((word) => word.length >= 2);
}

export function emailLooksValid(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

export function phoneLooksValid(value: string): boolean {
  const digits = value.replace(/\D/g, '');
  return digits.length >= 8 && digits.length <= 15;
}

export function ageIsAllowed(value: number): boolean {
  return Number.isInteger(value) && value >= MIN_AGE && value <= MAX_AGE;
}

export function formatCertificateDate(value: string, locale: 'ar' | 'en'): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}
