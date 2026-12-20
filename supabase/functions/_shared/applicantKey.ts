// The duplicate-application key.
//
// With no account there is nothing that makes two submissions by the same family
// the same row, so the register needs a key of its own (approved plan rev 7,
// section 5.3): an HMAC over the guardian phone, the date of birth and the
// normalised name. The database holds the key and a unique index over open
// applications only, so a double tap is refused while a genuine re-application
// after a rejection still goes through.
//
// The key is a secret in the function environment, never in the database and
// never in the browser: without it the stored HMAC cannot be reversed into a
// phone number, a name or a date of birth.
//
// Kept free of Deno APIs (globalThis.crypto only, which Node 22 also provides)
// so the unit tests exercise the real HMAC with synthetic keys.

export const DUPLICATE_KEY_BYTES = 32;

const encoder = new TextEncoder();

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/** Decode a 32-byte key from base64 or 64 hex characters; anything else throws. */
export function decodeDuplicateKey(secret: string | undefined | null): Uint8Array {
  if (!secret || !secret.trim()) throw new Error('duplicate key is not configured');
  const trimmed = secret.trim();
  let bytes: Uint8Array;
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    bytes = hexToBytes(trimmed);
  } else {
    const binary = atob(trimmed);
    bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  }
  if (bytes.length !== DUPLICATE_KEY_BYTES) throw new Error('duplicate key must be 32 bytes');
  return bytes;
}

/**
 * One spelling per name: trimmed, inner whitespace collapsed, lowercased.
 * Arabic letters are left as typed; only the shape around them is normalised,
 * so "Ahmed  Mohamed " and "ahmed mohamed" are the same application.
 */
export function normalizeNameForKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

export interface DuplicateKeyParts {
  guardianPhone: string;
  dateOfBirth: string;
  studentName: string;
}

/**
 * The key itself. Deterministic for one secret and one family, and useless
 * without the secret.
 */
export async function computeDuplicateKey(
  key: Uint8Array,
  parts: DuplicateKeyParts,
): Promise<Uint8Array> {
  if (key.length !== DUPLICATE_KEY_BYTES) throw new Error('duplicate key must be 32 bytes');
  const phone = parts.guardianPhone.replace(/\D/g, '');
  const material = [
    'admissions-duplicate-v1',
    phone,
    parts.dateOfBirth.trim(),
    normalizeNameForKey(parts.studentName),
  ].join('|');
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    key as unknown as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(material));
  const bytes = new Uint8Array(signature);
  if (bytes.length !== DUPLICATE_KEY_BYTES) throw new Error('unexpected hmac length');
  return bytes;
}
