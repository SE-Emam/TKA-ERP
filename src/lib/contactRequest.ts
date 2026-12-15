/**
 * Guardian contact request — pure helpers for the public first-contact form.
 *
 * The page, the unit test and any future caller share this normalization so the
 * value the database receives is predictable. The database re-checks the same
 * rules (`contact_requests_phone_format`, name length, consent), because a
 * client-side check is a courtesy, never a control.
 */

/** Mirrors the `contact_requests_phone_format` check: optional + then 8-15 digits. */
export const CONTACT_PHONE_STORED_PATTERN = /^\+?[0-9]{8,15}$/;

export const GUARDIAN_NAME_MIN = 2;
export const GUARDIAN_NAME_MAX = 80;

export type ContactRequestFieldError =
  | 'name_required'
  | 'name_length'
  | 'phone_required'
  | 'phone_invalid'
  | 'consent_required';

/**
 * Rewrites the ways a family types one Egyptian number into a single stored
 * form. Unrecognized input is returned as `+` plus its digits, and the caller
 * still validates the result.
 *
 *   01012345678     -> +201012345678
 *   +20 101 234 5678-> +201012345678
 *   00201012345678  -> +201012345678
 *   1012345678      -> +201012345678   (mobile typed without the trunk 0)
 *   0223456789      -> +20223456789    (landline)
 *   966501234567    -> +966501234567   (international, kept as typed)
 */
export function normalizeContactPhone(raw: string): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';

  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';

  if (trimmed.startsWith('00')) return `+${digits.slice(2)}`;
  if (trimmed.startsWith('+')) return `+${digits}`;
  if (/^1[0125][0-9]{8}$/.test(digits)) return `+20${digits}`;
  if (digits.startsWith('0')) return `+20${digits.slice(1)}`;
  return `+${digits}`;
}

/** True when the normalized value would satisfy the database check. */
export function isValidContactPhone(normalized: string): boolean {
  if (!CONTACT_PHONE_STORED_PATTERN.test(normalized)) return false;
  // An Egyptian number must keep a usable length once +20 is prefixed.
  if (normalized.startsWith('+20')) return normalized.length >= 12;
  return true;
}

/** Collapses runs of whitespace so the stored name has no padding. */
export function normalizeGuardianName(raw: string): string {
  return (raw ?? '').trim().replace(/\s+/g, ' ');
}

export function isValidGuardianName(name: string): boolean {
  const value = normalizeGuardianName(name);
  if (value.length < GUARDIAN_NAME_MIN || value.length > GUARDIAN_NAME_MAX) return false;
  return /\p{L}/u.test(value);
}

export interface ContactRequestInput {
  guardianName: string;
  phone: string;
  consentGiven: boolean;
}

/**
 * Returns every problem with the intake, in field order. An empty list means
 * the request may be sent.
 */
export function validateContactRequest(input: ContactRequestInput): ContactRequestFieldError[] {
  const errors: ContactRequestFieldError[] = [];

  const name = normalizeGuardianName(input.guardianName);
  if (!name) {
    errors.push('name_required');
  } else if (!isValidGuardianName(name)) {
    errors.push('name_length');
  }

  const phone = normalizeContactPhone(input.phone);
  if (!phone) {
    errors.push('phone_required');
  } else if (!isValidContactPhone(phone)) {
    errors.push('phone_invalid');
  }

  if (!input.consentGiven) errors.push('consent_required');

  return errors;
}

/* ---------------------------------------------------------------------------
 * Staff queue: the shape the admin screen reads, and the pure helpers that map
 * and filter it. Kept here (not in the component) so both can be tested without
 * a browser or a backend.
 * ------------------------------------------------------------------------- */

export const CONTACT_REQUEST_STATUSES = ['new', 'contacted', 'closed'] as const;
export type ContactRequestStatus = (typeof CONTACT_REQUEST_STATUSES)[number];
export type ContactRequestFilter = ContactRequestStatus | 'all';

/** One select string, so the screen and its test agree on the columns. */
export const CONTACT_REQUEST_QUEUE_SELECT =
  'id, guardian_name, phone, locale, consent_given, status, created_at, course:courses(id, title)';

export interface ContactRequestQueueRow {
  id: string;
  guardianName: string;
  phone: string;
  locale: 'ar' | 'en';
  consentGiven: boolean;
  status: ContactRequestStatus;
  createdAt: string;
  programmeTitle: string | null;
}

export function isContactRequestStatus(value: unknown): value is ContactRequestStatus {
  return typeof value === 'string' && (CONTACT_REQUEST_STATUSES as readonly string[]).includes(value);
}

/**
 * Maps one row as PostgREST returns it. Returns null for a row that cannot be
 * shown safely (missing id, name, phone or an unknown status) so the caller can
 * drop it instead of rendering a half-empty row.
 */
export function mapContactRequestRow(raw: unknown): ContactRequestQueueRow | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;

  const id = typeof row.id === 'string' ? row.id : '';
  const guardianName = typeof row.guardian_name === 'string' ? row.guardian_name.trim() : '';
  const phone = typeof row.phone === 'string' ? row.phone.trim() : '';
  if (!id || !guardianName || !phone) return null;
  if (!isContactRequestStatus(row.status)) return null;

  // `course` comes back as an object for a many-to-one relation, but a bare
  // array is tolerated so a PostgREST shape change cannot blank the programme.
  const relation = row.course;
  const course = Array.isArray(relation) ? relation[0] : relation;
  const programmeTitle =
    course && typeof course === 'object' && typeof (course as { title?: unknown }).title === 'string'
      ? (course as { title: string }).title
      : null;

  return {
    id,
    guardianName,
    phone,
    locale: row.locale === 'en' ? 'en' : 'ar',
    consentGiven: row.consent_given === true,
    status: row.status,
    createdAt: typeof row.created_at === 'string' ? row.created_at : '',
    programmeTitle,
  };
}

export function filterContactRequests(
  rows: ContactRequestQueueRow[],
  filter: ContactRequestFilter,
): ContactRequestQueueRow[] {
  return filter === 'all' ? rows : rows.filter((row) => row.status === filter);
}

export function countContactRequestsByStatus(
  rows: ContactRequestQueueRow[],
): Record<ContactRequestStatus, number> {
  const counts: Record<ContactRequestStatus, number> = { new: 0, contacted: 0, closed: 0 };
  for (const row of rows) counts[row.status] += 1;
  return counts;
}

/** Short, locale-aware date for the queue; falls back to the raw value. */
export function formatContactRequestDate(value: string, locale: 'ar' | 'en'): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}
