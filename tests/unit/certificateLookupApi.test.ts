// Unit tests for the certificate lookup API (gap V7: no unit tests existed).
// Run with: node --experimental-strip-types tests/unit/certificateLookupApi.test.ts
import assert from 'node:assert/strict';
import {
  isServiceUnavailable,
  safeDocumentUrl,
  isThrottleRefusal,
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
  assert.equal(
    isServiceUnavailable('The verification service is not connected in this preview, so certificates cannot be checked here. Nothing was sent or stored.'),
    true,
  );
  assert.equal(isServiceUnavailable('Verification could not be completed right now.'), false);
});

await test('never falls back to the legacy single-argument signature', async () => {
  const calls: Array<Record<string, unknown>> = [];
  const client = {
    rpc: async (_fn: string, args: Record<string, unknown>) => {
      calls.push(args);
      return {
        data: null,
        error: {
          message:
            'Could not find the function public.public_certificate_lookup(p_search_mode, p_search_value) in the schema cache',
        },
      };
    },
  };
  const outcome = await lookupCertificates(client, 'number', 'SYNTHETIC-CERT-001');
  assert.deepEqual(outcome, { kind: 'unavailable' });
  assert.equal(calls.length, 1, 'the page must make exactly one lookup call');
  assert.deepEqual(Object.keys(calls[0]).sort(), ['p_search_mode', 'p_search_value']);
  assert.ok(!('p_certificate_number' in calls[0]), 'the legacy signature must never be called');
});

await test('certificate-number lookups use the one reviewed RPC shape', async () => {
  const calls: Array<Record<string, unknown>> = [];
  const client = {
    rpc: async (_fn: string, args: Record<string, unknown>) => {
      calls.push(args);
      return { data: [], error: null };
    },
  };
  const outcome = await lookupCertificates(client, 'number', 'SYNTHETIC-CERT-001');
  assert.deepEqual(outcome, { kind: 'not_found' });
  assert.deepEqual(calls, [{ p_search_mode: 'number', p_search_value: 'SYNTHETIC-CERT-001' }]);
});

await test('maps a per-value throttle refusal to its own state, not to "unavailable"', async () => {
  const client = fakeClient(() => ({
    data: null,
    error: { code: '54000', message: 'too many verification attempts for this value; try again later' },
  }));
  assert.deepEqual(await lookupCertificates(client, 'number', 'SYNTHETIC-CERT-001'), { kind: 'throttled' });
  assert.equal(isThrottleRefusal('too many verification attempts for this value; try again later'), true);
  assert.equal(isThrottleRefusal('public certificate lookup is not enabled'), false);
});

await test('reports not_found for an empty result set', async () => {
  const client = fakeClient(() => ({ data: [], error: null }));
  assert.deepEqual(await lookupCertificates(client, 'number', 'NOPE'), { kind: 'not_found' });
});

function fakeFunctions(handler: (name: string, body: unknown) => { data: unknown; error: { message: string; context?: { status?: number } } | null }) {
  const calls: { name: string; body: unknown }[] = [];
  return {
    calls,
    client: {
      rpc: async () => {
        throw new Error('the national-ID path must not touch the database RPC');
      },
      functions: {
        invoke: async (name: string, options: { body: unknown }) => {
          calls.push({ name, body: options.body });
          return handler(name, options.body);
        },
      },
    },
  };
}

await test('national-ID mode goes through the edge function, never the database RPC', async () => {
  const { calls, client } = fakeFunctions(() => ({
    data: {
      rows: [
        { certificate_number: 'N1', issued_at: '2025-01-01T00:00:00Z', student_name: 'A', course_name: 'C' },
        { certificate_number: 'N2', issued_at: '2026-02-01T00:00:00Z', student_name: 'A', course_name: 'D' },
      ],
    },
    error: null,
  }));
  const outcome = await lookupCertificates(client, 'national-id', '29001011234567');
  assert.equal(outcome.kind, 'results');
  if (outcome.kind === 'results') assert.equal(outcome.rows[0].certificate_number, 'N2');
  assert.deepEqual(calls, [{ name: 'certificate-lookup', body: { national_id: '29001011234567' } }]);
});

await test('national-ID mode reports unavailable when the function is absent or refuses', async () => {
  assert.deepEqual(
    await lookupCertificates(fakeClient(() => ({ data: null, error: null })), 'national-id', '29001011234567'),
    { kind: 'unavailable' },
  );
  const { client } = fakeFunctions(() => ({ data: null, error: { message: 'lookup is not configured', context: { status: 503 } } }));
  assert.deepEqual(await lookupCertificates(client, 'national-id', '29001011234567'), { kind: 'unavailable' });
});

await test('a throttled national-ID refusal is its own state, not "unavailable"', async () => {
  const { client } = fakeFunctions(() => ({
    data: null,
    error: { message: 'Edge Function returned a non-2xx status code', context: { status: 429 } },
  }));
  assert.deepEqual(await lookupCertificates(client, 'national-id', '29001011234567'), { kind: 'throttled' });
});

await test('only an absolute https document link may reach the page', () => {
  assert.equal(safeDocumentUrl('https://drive.example.test/cert.pdf'), 'https://drive.example.test/cert.pdf');
  assert.equal(safeDocumentUrl('  https://drive.example.test/cert.pdf  '), 'https://drive.example.test/cert.pdf');
  for (const bad of [
    'http://drive.example.test/cert.pdf',
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    '/relative/cert.pdf',
    'cert.pdf',
    '',
    '   ',
    null,
    undefined,
    42,
  ]) {
    assert.equal(safeDocumentUrl(bad as unknown), null, String(bad));
  }
});

await test('formats issue dates for both locales and tolerates bad input', () => {
  assert.equal(formatIssueDate(null, 'en'), '—');
  assert.equal(formatIssueDate('not-a-date', 'ar'), '—');
  assert.ok(formatIssueDate('2026-03-04T00:00:00Z', 'en').includes('2026'));
});

await test('the service classifier only ever sees a raw error, never localized copy', () => {
  // The certificate page used to throw its own localized "not enabled" text and
  // pass that text back through isServiceUnavailable(), whose patterns are
  // English. English matched by accident; Arabic never did, so an Arabic
  // visitor was told "try again shortly" for a service that is switched off.
  // The page now sets both known states directly. This records the trap: the
  // English sentence below matching is the accident, not the contract.
  assert.equal(
    isServiceUnavailable('خدمة التحقق من الشهادات غير مفعّلة بعد. لم يُرسل أي رقم ولم يُحفظ.'),
    false,
  );
  assert.equal(
    isServiceUnavailable('Certificate verification is not enabled yet. Nothing was sent or stored.'),
    true,
  );
  assert.equal(isServiceUnavailable('public certificate lookup is not enabled'), true);
});

console.log(results.join('\n'));
console.log(`\n${results.length} unit cases PASSED`);
