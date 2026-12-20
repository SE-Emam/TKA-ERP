// Shared helpers for the encrypted admissions write path.
//
// The applicant's nine fields are sealed as one AES-256-GCM blob inside an edge
// function, so the key never reaches the browser bundle, the database, a log
// line or an error message. The row keeps only the sealed blob, the key version
// that sealed it, and the identifiers the workflow needs.
//
// Blob layout: [seal format version:1][key version:1][iv:12][ciphertext][tag:16]
//
// Additional authenticated data binds the blob to its own row (id, applicant,
// kind, course), so a ciphertext copied to another row fails to open instead of
// silently decrypting someone else's data.
//
// Kept free of Deno APIs (globalThis.crypto only, which Node 22 also provides)
// so the unit tests exercise the real crypto with synthetic keys.

export const KEY_BYTES = 32;
export const SEAL_FORMAT_VERSION = 1;
export const IV_BYTES = 12;
export const TAG_BYTES = 16;
export const MIN_SEALED_BYTES = 2 + IV_BYTES + TAG_BYTES;

/**
 * The fields the admissions form asks for, all required.
 *
 * `studentNameAr` joined on 2026-12-20 (owner decision D7, 05:56): the student
 * name is two fields, one Arabic and one English, both required.
 */
export const APPLICANT_FIELDS = [
  'studentName',
  'studentNameAr',
  'dateOfBirth',
  'country',
  'guardianPhone',
  'whatsapp',
  'address',
  'email',
  'courseId',
] as const;

/**
 * Fields an older application may still carry.
 *
 * The national ID left the public form on 2026-12-20: the family enters it
 * after approval, from the student page, and the national-ID writer seals it
 * separately. A sealed blob that still holds it opens exactly as before,
 * because the payload is JSON and the reader tolerates a missing key.
 */
export const OPTIONAL_APPLICANT_FIELDS = ['nationalId'] as const;

export type ApplicantField = (typeof APPLICANT_FIELDS)[number];
export type OptionalApplicantField = (typeof OPTIONAL_APPLICANT_FIELDS)[number];
export type ApplicantData = Record<ApplicantField, string> &
  Partial<Record<OptionalApplicantField, string>>;

export class KeyNotConfiguredError extends Error {
  constructor(message = 'applicant data key is not configured') {
    super(message);
    this.name = 'KeyNotConfiguredError';
  }
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/** Decode a 32-byte key from base64 or 64 hex characters; anything else throws. */
export function decodeApplicantKey(secret: string | undefined | null): Uint8Array {
  if (!secret || !secret.trim()) throw new KeyNotConfiguredError();
  const trimmed = secret.trim();
  let bytes: Uint8Array;
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    bytes = hexToBytes(trimmed);
  } else {
    let binary: string;
    try {
      binary = atob(trimmed);
    } catch {
      throw new KeyNotConfiguredError('applicant data key must be base64 or 64 hex characters');
    }
    bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  }
  if (bytes.length !== KEY_BYTES) throw new KeyNotConfiguredError('applicant data key must be 32 bytes');
  return bytes;
}

/** The key version a new row is sealed with. Unset or invalid is a configuration error. */
export function readKeyVersion(value: string | undefined | null): number {
  const parsed = Number.parseInt(String(value ?? '').trim(), 10);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 255) {
    throw new KeyNotConfiguredError('applicant data key version is not configured');
  }
  return parsed;
}

/** Bound to the row: a blob cannot be moved to another admission. */
export function applicantAad(row: {
  id: string;
  applicantUserId: string;
  kind: string;
  courseId: string;
}): Uint8Array {
  return new TextEncoder().encode(
    ['admissions-applicant-data', row.id, row.applicantUserId, row.kind, row.courseId].join('|'),
  );
}

async function importKey(key: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', key as unknown as BufferSource, 'AES-GCM', false, [
    'encrypt',
    'decrypt',
  ]);
}

export async function sealApplicantData(
  data: ApplicantData,
  key: Uint8Array,
  keyVersion: number,
  aad: Uint8Array,
): Promise<Uint8Array> {
  if (key.length !== KEY_BYTES) throw new KeyNotConfiguredError('applicant data key must be 32 bytes');
  if (!Number.isInteger(keyVersion) || keyVersion < 1 || keyVersion > 255) {
    throw new KeyNotConfiguredError('applicant data key version is not configured');
  }
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const plaintext = new TextEncoder().encode(JSON.stringify(data));
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv as unknown as BufferSource, additionalData: aad as unknown as BufferSource },
      await importKey(key),
      plaintext,
    ),
  );
  const out = new Uint8Array(2 + IV_BYTES + sealed.length);
  out[0] = SEAL_FORMAT_VERSION;
  out[1] = keyVersion;
  out.set(iv, 2);
  out.set(sealed, 2 + IV_BYTES);
  return out;
}

export async function openApplicantData(
  blob: Uint8Array,
  key: Uint8Array,
  aad: Uint8Array,
): Promise<ApplicantData> {
  if (blob.length < MIN_SEALED_BYTES) throw new Error('sealed applicant data is too short');
  if (blob[0] !== SEAL_FORMAT_VERSION) throw new Error('unsupported seal format');
  const iv = blob.slice(2, 2 + IV_BYTES);
  const body = blob.slice(2 + IV_BYTES);
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as unknown as BufferSource, additionalData: aad as unknown as BufferSource },
    await importKey(key),
    body as unknown as BufferSource,
  );
  return JSON.parse(new TextDecoder().decode(plaintext)) as ApplicantData;
}

export function sealedKeyVersion(blob: Uint8Array): number {
  if (blob.length < MIN_SEALED_BYTES) throw new Error('sealed applicant data is too short');
  return blob[1];
}

/** True when the value would put plaintext PII in a log line or an error message. */
export function containsPlaintextPii(text: string, data: Partial<ApplicantData>): boolean {
  const digits = (value?: string) => (value ?? '').replace(/\D/g, '');
  const nationalId = digits(data.nationalId);
  if (nationalId.length === 14 && text.replace(/\D/g, '').includes(nationalId)) return true;
  const phone = digits(data.guardianPhone);
  if (phone.length >= 8 && text.replace(/\D/g, '').includes(phone)) return true;
  if (data.email && data.email.trim() && text.toLowerCase().includes(data.email.trim().toLowerCase())) return true;
  if (data.studentName && data.studentName.trim().length > 3) {
    return text.toLowerCase().includes(data.studentName.trim().toLowerCase());
  }
  return false;
}
