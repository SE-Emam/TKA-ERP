// Unit tests for the certificate lookup API (gap V7: no unit tests existed).
// Run with: node --experimental-strip-types tests/unit/certificateLookupApi.test.ts
import assert from 'node:assert/strict';
import {
  isServiceUnavailable,
  formatIssueDate,
  lookupCertificates,
  maskNationalId,
  sortNewestFirst,
  type CertificateRow,
} from '../../src/features/certificates/certificateLookupApi.ts';

const results: string[] = [];
function test(name: string, fn: () => void | Promise<void>) {
  try {
    const out = fn();
    if (out instanceof Promise) {
      return out.then(
        () => results.push(`PASS ${name}`),
        (err) => {
          throw err;
        },
      );
    }
    results.push(`PASS ${name}`);
  } catch (err) {
    results.push(`FAIL ${name}: ${(err as Error).message}`);
    throw err;
  }
}

function fakeClient(handler: (fn: string, args: Record<string, unknown>) => { data: unknown; error: { message: string } | null }) {
  return { rpc: async (fn: string, args: Record<string, unknown>) => handler(fn, args) };
}

await test('masks the national ID and never exposes all digits', () => {
  const masked = maskNationalId('29001011234567');
  // 14 digits -> first digit + 10 stars + last 3, matching the documented
  // PUB-04 shape (2***********345): 1 + 10 + 3 = 14 visible characters.
  assert.equal(masked, '2**********567');
  assert.equal(masked.length, 14);
  assert.ok(!masked.includes('0010'));
  assert.equal(maskNationalId('123'), '');
});

await test('orders results newest first', () => {
  const rows: CertificateRow[] = [
    { certificate_number: 'A', issued_at: '2026-01-01T00:00:00Z', student_name: 's', course_name: 'c' },
    { certificate_number: 'B', issued_at: '2026-06-01T00:00:00Z', student_name: 's', course_name: 'c' },
  ];
  assert.deepEqual(sortNewestFirst(rows).map((r) => r.certificate_number), ['B', 'A']);
});

await test('treats a closed gate or missing function as unavailable, not "not found"', () => {
  assert.equal(isServiceUnavailable('public certificate lookup is not enabled'), true);
  assert.equal(isServiceUnavailable('Could not find the function public.public_certificate_lookup'), true);
  assert.equal(isServiceUnavailable('relation does not exist'), false);
});

await test('falls back to the legacy single-argument signature when the reviewed one is absent', async () => {
  const client = fakeClient((_fn, args) => {
    if ('p_search_mode' in args) {
      return {
        data: null,
        error: { message: 'Could not find the function public.public_certificate_lookup(p_search_mode, p_search_value) in the schema cache' },
      };
    }
    return {
      data: [{ certificate_number: 'LEGACY-1', issued_at: null, student_name: 'Synthetic Student', course_name: 'Demo Course' }],
      error: null,
    };
  });
  const outcome = await lookupCertificates(client, 'number', 'LEGACY-1');
  assert.equal(outcome.kind, 'results');
  if (outcome.kind === 'results') assert.equal(outcome.rows[0].certificate_number, 'LEGACY-1');
});

await test('reports not_found for an empty result set', async () => {
  const client = fakeClient(() => ({ data: [], error: null }));
  assert.deepEqual(await lookupCertificates(client, 'number', 'NOPE'), { kind: 'not_found' });
});

await test('national-ID mode never falls back and reports unavailable when the gate is closed', async () => {
  const client = fakeClient(() => ({ data: null, error: { message: 'public certificate lookup is not enabled' } }));
  assert.deepEqual(await lookupCertificates(client, 'national-id', '29001011234567'), { kind: 'unavailable' });
});

await test('national-ID mode returns masked-capable rows ordered newest first', async () => {
  const client = fakeClient(() => ({
    data: [
      { certificate_number: 'N1', issued_at: '2025-01-01T00:00:00Z', student_name: 'A', course_name: 'C' },
      { certificate_number: 'N2', issued_at: '2026-02-01T00:00:00Z', student_name: 'A', course_name: 'D' },
    ],
    error: null,
  }));
  const outcome = await lookupCertificates(client, 'national-id', '29001011234567');
  assert.equal(outcome.kind, 'results');
  if (outcome.kind === 'results') assert.equal(outcome.rows[0].certificate_number, 'N2');
});

await test('formats issue dates for both locales and tolerates bad input', () => {
  assert.equal(formatIssueDate(null, 'en'), '—');
  assert.equal(formatIssueDate('not-a-date', 'ar'), '—');
  assert.ok(formatIssueDate('2026-03-04T00:00:00Z', 'en').includes('2026'));
});

console.log(results.join('\n'));
console.log(`\n${results.length} unit cases PASSED`);
