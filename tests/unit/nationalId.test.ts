// Unit tests for the national-ID crypto helpers (finding A11, option A).
// Real WebCrypto with synthetic keys: no Deno, no network, no real secret.
// Run with: node --experimental-strip-types tests/unit/nationalId.test.ts
import assert from 'node:assert/strict';
import {
  HMAC_BYTES,
  IV_BYTES,
  KEY_BYTES,
  SEAL_VERSION,
  bytesEqual,
  computeLookupHmac,
  decodeKey,
  hashSource,
  normalizeNationalId,
  openNationalId,
  parseClientSource,
  sealNationalId,
} from '../../supabase/functions/_shared/nationalId.ts';

const results: string[] = [];
async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    results.push(`PASS ${name}`);
  } catch (err) {
    results.push(`FAIL ${name}: ${(err as Error).message}`);
    throw err;
  }
}

const KEY_A = new Uint8Array(KEY_BYTES).fill(7);
const KEY_B = new Uint8Array(KEY_BYTES).fill(9);
const KEY_HEX = '07'.repeat(KEY_BYTES);
const ID = '29901011234567';

await test('normalises a national ID and refuses anything that is not fourteen digits', () => {
  assert.equal(normalizeNationalId('29901011234567'), ID);
  assert.equal(normalizeNationalId(' 299-0101-1234567 '), ID);
  for (const bad of ['2990101123456', '299010112345678', 'abcdefghijklmn', '', null, undefined, 42]) {
    assert.equal(normalizeNationalId(bad as unknown), null, JSON.stringify(bad));
  }
});

await test('decodes a 32-byte key from hex or base64 and refuses anything else', () => {
  assert.deepEqual(decodeKey(KEY_HEX), KEY_A);
  const base64 = btoa(String.fromCharCode(...KEY_A));
  assert.deepEqual(decodeKey(base64), KEY_A);
  assert.throws(() => decodeKey(''), /not configured/);
  assert.throws(() => decodeKey(undefined), /not configured/);
  assert.throws(() => decodeKey('abcd'), /32 bytes/);
  assert.throws(() => decodeKey('00'.repeat(16)), /32 bytes/);
});

await test('the lookup index is 32 bytes, deterministic, and key-dependent', async () => {
  const a = await computeLookupHmac(KEY_A, ID);
  const b = await computeLookupHmac(KEY_A, ID);
  const c = await computeLookupHmac(KEY_B, ID);
  const d = await computeLookupHmac(KEY_A, '29901011234568');
  assert.equal(a.length, HMAC_BYTES);
  assert.equal(bytesEqual(a, b), true);
  assert.equal(bytesEqual(a, c), false);
  assert.equal(bytesEqual(a, d), false);
});

await test('sealing round-trips and never stores the plaintext', async () => {
  const sealed = await sealNationalId(KEY_A, ID);
  assert.equal(sealed[0], SEAL_VERSION);
  assert.equal(sealed.length, 1 + IV_BYTES + ID.length + 16);
  const text = new TextDecoder().decode(sealed);
  assert.equal(text.includes(ID), false);
  assert.equal(await openNationalId(KEY_A, sealed), ID);
});

await test('two seals of the same value differ (random IV)', async () => {
  const one = await sealNationalId(KEY_A, ID);
  const two = await sealNationalId(KEY_A, ID);
  assert.equal(bytesEqual(one, two), false);
  assert.equal(await openNationalId(KEY_A, two), ID);
});

await test('a tampered sealed value is refused', async () => {
  const sealed = await sealNationalId(KEY_A, ID);
  const tampered = new Uint8Array(sealed);
  tampered[tampered.length - 1] ^= 0xff;
  await assert.rejects(() => openNationalId(KEY_A, tampered));
  await assert.rejects(() => openNationalId(KEY_B, sealed));
});

await test('a sealed value with an unknown version byte is refused', async () => {
  const sealed = await sealNationalId(KEY_A, ID);
  sealed[0] = 9;
  await assert.rejects(() => openNationalId(KEY_A, sealed), /unsupported/);
});

await test('source keys are stable digests and differ per source', async () => {
  const a = await hashSource('203.0.113.7');
  const b = await hashSource('203.0.113.7');
  const c = await hashSource('203.0.113.8');
  assert.equal(a.length, 32);
  assert.equal(bytesEqual(a, b), true);
  assert.equal(bytesEqual(a, c), false);
  assert.equal(new TextDecoder().decode(a).includes('203.0.113.7'), false);
});

await test('reads the client source from the forwarding headers only', () => {
  const first = new Headers({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' });
  assert.equal(parseClientSource(first), '203.0.113.7');
  const real = new Headers({ 'x-real-ip': '198.51.100.9' });
  assert.equal(parseClientSource(real), '198.51.100.9');
  assert.equal(parseClientSource(new Headers()), null);
});

console.log(results.join('\n'));
console.log(`\n${results.length} unit cases PASSED`);
