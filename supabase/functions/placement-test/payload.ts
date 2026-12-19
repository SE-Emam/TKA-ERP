// Request shapes for the placement test, checked before anything reaches the
// database. Every refusal is a fixed message with no value in it, the same rule
// the contact intake uses.
//
// Free of Deno and network APIs, so the unit tests exercise it directly.
import { MAX_AGE, MIN_AGE } from './engine.ts';

export const MAX_NAME_LENGTH = 80;
export const MAX_EMAIL_LENGTH = 120;
export const MIN_PHONE_DIGITS = 8;
export const MAX_PHONE_DIGITS = 15;

export type Refusal = { ok: false; status: number; error: string };

const CONTROL = /[\u0000-\u001f\u007f]/;
const NAME_WORD = /^[\p{L}][\p{L}.'-]*$/u;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CERTIFICATE_CODE = /^[A-HJ-NP-Z2-9]{10}$/;

export interface StartInput {
  name: string;
  phone: string;
  email: string;
  age: number;
  locale: 'ar' | 'en';
}

export function normalizePhone(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const plus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < MIN_PHONE_DIGITS || digits.length > MAX_PHONE_DIGITS) return null;
  return plus ? `+${digits}` : digits;
}

/**
 * The owner asked for the full triple name (الاسم ثلاثي), so three words is the
 * floor, not a suggestion. Letters, spaces, dots, hyphens and apostrophes only:
 * no digits, no markup.
 */
export function normalizeName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (trimmed.length < 5 || trimmed.length > MAX_NAME_LENGTH) return null;
  if (CONTROL.test(trimmed)) return null;
  const words = trimmed.split(' ');
  if (words.length < 3) return null;
  if (!words.every((word) => word.length >= 2 && NAME_WORD.test(word))) return null;
  return trimmed;
}

export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().toLowerCase();
  if (trimmed.length < 5 || trimmed.length > MAX_EMAIL_LENGTH) return null;
  if (CONTROL.test(trimmed) || !EMAIL.test(trimmed)) return null;
  return trimmed;
}

export function normalizeAge(value: unknown): number | null {
  const age = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  if (!Number.isInteger(age)) return null;
  if (age < MIN_AGE || age > MAX_AGE) return null;
  return age;
}

export type StartAccepted = { ok: true; input: StartInput };

export function validateStart(body: unknown): StartAccepted | Refusal {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, status: 400, error: 'invalid request' };
  }
  const record = body as Record<string, unknown>;
  const name = normalizeName(record.name);
  const phone = normalizePhone(record.phone);
  const email = normalizeEmail(record.email);
  const age = normalizeAge(record.age);
  if (!name || !phone || !email || age === null) return { ok: false, status: 400, error: 'invalid request' };
  if (record.consent !== true) return { ok: false, status: 400, error: 'invalid request' };
  const locale = record.locale === undefined || record.locale === null ? 'ar' : record.locale;
  if (locale !== 'ar' && locale !== 'en') return { ok: false, status: 400, error: 'invalid request' };
  return { ok: true, input: { name, phone, email, age, locale } };
}

export interface AnswerInput {
  attemptId: string;
  position: number;
  itemId: string;
  /** null means the timer ran out before an answer was chosen. */
  chosen: number | null;
  elapsedMs: number;
}

export function validateAnswer(body: unknown): { ok: true; input: AnswerInput } | Refusal {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, status: 400, error: 'invalid request' };
  }
  const record = body as Record<string, unknown>;
  const attemptId = typeof record.attempt_id === 'string' ? record.attempt_id.trim() : '';
  if (!UUID.test(attemptId)) return { ok: false, status: 400, error: 'invalid request' };
  const position = Number(record.position);
  if (!Number.isInteger(position) || position < 0 || position > 40) {
    return { ok: false, status: 400, error: 'invalid request' };
  }
  const itemId = typeof record.item_id === 'string' ? record.item_id.trim() : '';
  if (!/^[a-z0-9-]{3,40}$/.test(itemId)) return { ok: false, status: 400, error: 'invalid request' };
  const raw = record.chosen;
  const chosen = raw === null || raw === undefined ? null : Number(raw);
  if (chosen !== null && (!Number.isInteger(chosen) || chosen < 0 || chosen > 3)) {
    return { ok: false, status: 400, error: 'invalid request' };
  }
  const elapsedMs = Number(record.elapsed_ms);
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0 || elapsedMs > 60 * 60 * 1000) {
    return { ok: false, status: 400, error: 'invalid request' };
  }
  return { ok: true, input: { attemptId, position, itemId, chosen, elapsedMs } };
}

export function normalizeCertificateCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const code = value.trim().toUpperCase();
  return CERTIFICATE_CODE.test(code) ? code : null;
}

export function normalizeAttemptId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const id = value.trim();
  return UUID.test(id) ? id : null;
}
