// Shared helpers for the national-ID trusted path (finding A11, option A).
//
// One place computes the two things the database must never derive itself:
//   * the keyed lookup index (HMAC-SHA256 over the fourteen digits), and
//   * the sealed ciphertext (AES-256-GCM, version byte + IV + ciphertext + tag).
//
// Both keys live only in the edge function environment. They are never in the
// repository, never in a database setting and never in the browser bundle.
//
// Kept free of Deno APIs (only globalThis.crypto, which Node 22 also provides)
// so the unit tests can exercise the real crypto with synthetic keys.

export const HMAC_BYTES = 32;
export const KEY_BYTES = 32;
export const SEAL_VERSION = 1;
export const IV_BYTES = 12;
export const TAG_BYTES = 16;
export const SEAL_MIN_BYTES = 1 + IV_BYTES + TAG_BYTES;

/** Fourteen digits, nothing else. Returns null for anything that is not. */
export function normalizeNationalId(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const digits = String(value).replace(/\D/g, '');
  if (digits.length !== 14) return null;
  return digits;
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/**
 * Decode a 32-byte key from base64 or hex. Anything that does not decode to
 * exactly 32 bytes throws: a short key must fail loudly, not weaken the HMAC.
 */
export function decodeKey(secret: string | undefined | null): Uint8Array {
  if (!secret) throw new Error('national id key is not configured');
  const trimmed = secret.trim();
  let bytes: Uint8Array;
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    bytes = hexToBytes(trimmed);
  } else {
    const binary = atob(trimmed);
    bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  }
  if (bytes.length !== KEY_BYTES) throw new Error('national id key must be 32 bytes');
  return bytes;
}

async function importHmacKey(key: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}

async function importAesKey(key: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', key, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** The keyed lookup index: deterministic for one key, useless without it. */
export async function computeLookupHmac(key: Uint8Array, digits: string): Promise<Uint8Array> {
  const signature = await crypto.subtle.sign('HMAC', await importHmacKey(key), encoder.encode(digits));
  const bytes = new Uint8Array(signature);
  if (bytes.length !== HMAC_BYTES) throw new Error('unexpected hmac length');
  return bytes;
}

/** Seal the national ID: version byte, 12-byte IV, ciphertext, 16-byte tag. */
export async function sealNationalId(key: Uint8Array, digits: string): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await importAesKey(key),
    encoder.encode(digits),
  );
  const body = new Uint8Array(sealed);
  const out = new Uint8Array(1 + IV_BYTES + body.length);
  out[0] = SEAL_VERSION;
  out.set(iv, 1);
  out.set(body, 1 + IV_BYTES);
  return out;
}

/**
 * Open a sealed value. Used by the rotation runbook and by the tests; no
 * request path calls it, so a running function can never decrypt.
 */
export async function openNationalId(key: Uint8Array, sealed: Uint8Array): Promise<string> {
  if (sealed.length < SEAL_MIN_BYTES) throw new Error('sealed value is too short');
  if (sealed[0] !== SEAL_VERSION) throw new Error('unsupported sealed version');
  const iv = sealed.slice(1, 1 + IV_BYTES);
  const body = sealed.slice(1 + IV_BYTES);
  const opened = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await importAesKey(key), body);
  return decoder.decode(opened);
}

/** A stable, non-reversible key for a request source. The raw address is never
 *  stored or logged; only this digest is. */
export async function hashSource(source: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(`source:${source}`));
  return new Uint8Array(digest);
}

/** First hop of x-forwarded-for, else x-real-ip, else null. */
export function parseClientSource(headers: Headers): string | null {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const real = headers.get('x-real-ip');
  if (real && real.trim()) return real.trim();
  return null;
}

/** Constant-shape equality for two byte strings. */
export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}
