// Pure rules for the guardian contact intake (gate readiness).
//
// The database already refuses a write while the gate is closed and constrains
// the row (consent required, phone format, name length, status new). This module
// is the server-side shape check in front of that, so a malformed request never
// reaches the database and the caller gets one generic refusal.
//
// Free of Deno and network APIs, so the unit tests exercise it directly.

export interface ContactRequestRow {
  guardian_name: string;
  phone: string;
  course_id: string | null;
  locale: 'ar' | 'en';
  consent_given: true;
  status: 'new';
}

export type Refusal = { ok: false; status: number; error: string };
export type Accepted = { ok: true; row: ContactRequestRow };

const NAME = /^[\p{L}][\p{L} .'-]*$/u;
const CONTROL = /[\u0000-\u001f\u007f]/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const MAX_NAME_LENGTH = 80;
export const MIN_PHONE_DIGITS = 8;
export const MAX_PHONE_DIGITS = 15;

/** Digits only, with an optional leading +, which is the shape the database
 *  check constraint expects. */
export function normalizePhone(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const plus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < MIN_PHONE_DIGITS || digits.length > MAX_PHONE_DIGITS) return null;
  return plus ? `+${digits}` : digits;
}

export function normalizeName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (trimmed.length < 2 || trimmed.length > MAX_NAME_LENGTH) return null;
  if (CONTROL.test(trimmed) || !NAME.test(trimmed)) return null;
  return trimmed;
}

/** Validate the intake body. Every refusal is a fixed message with no value in it. */
export function validateContactRequest(body: unknown): Accepted | Refusal {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, status: 400, error: 'invalid request' };
  }
  const record = body as Record<string, unknown>;

  const name = normalizeName(record.guardian_name);
  if (!name) return { ok: false, status: 400, error: 'invalid request' };

  const phone = normalizePhone(record.phone);
  if (!phone) return { ok: false, status: 400, error: 'invalid request' };

  const consent = record.consent_given;
  if (consent !== true) return { ok: false, status: 400, error: 'invalid request' };

  const locale = record.locale === undefined || record.locale === null ? 'ar' : record.locale;
  if (locale !== 'ar' && locale !== 'en') return { ok: false, status: 400, error: 'invalid request' };

  let courseId: string | null = null;
  if (record.course_id !== undefined && record.course_id !== null && record.course_id !== '') {
    if (typeof record.course_id !== 'string' || !UUID.test(record.course_id.trim())) {
      return { ok: false, status: 400, error: 'invalid request' };
    }
    courseId = record.course_id.trim();
  }

  return {
    ok: true,
    row: {
      guardian_name: name,
      phone,
      course_id: courseId,
      locale,
      consent_given: true,
      status: 'new',
    },
  };
}
