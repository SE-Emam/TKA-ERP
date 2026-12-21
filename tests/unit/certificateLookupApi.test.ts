// Unit tests for the certificate lookup API (gap V7: no unit tests existed).
// Run with: node --experimental-strip-types tests/unit/certificateLookupApi.test.ts
import assert from 'node:assert/strict';
import {
  isServiceUnavailable,
  isThrottleRefusal,
  formatIssueDate,
  lookupCertificates,
  maskNationalId,
  sortNewestFirst,
  type CertificateRow,
} from '../../src/features/certificates/certificateLookupApi.ts';
import {
  PLACEMENT_CODE_ALPHABET,
  isPlacementCertificateCode,
  normalisePlacementCertificateCode,
} from '../../src/lib/placementCertificateCode.ts';
import { certificateRobotsDirective } from '../../src/lib/robots.ts';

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

await test('serial search goes through the edge function, never the database RPC', async () => {
  const calls: Array<Record<string, unknown>> = [];
  const client = {
    rpc: async () => {
      throw new Error('serial search must not touch the database RPC: it has no per-source limit');
    },
    functions: {
      invoke: async (_name: string, options: { body: Record<string, unknown> }) => {
        calls.push(options.body);
        return { data: { rows: [] }, error: null };
      },
    },
  };
  const outcome = await lookupCertificates(client, 'number', '400213');
  assert.deepEqual(outcome, { kind: 'not_found' });
  assert.deepEqual(calls, [{ certificate_number: '400213' }]);
});

await test('a serial plus MK is sent unchanged: the function and the database validate it', async () => {
  const calls: Array<Record<string, unknown>> = [];
  const client = {
    functions: {
      invoke: async (_name: string, options: { body: Record<string, unknown> }) => {
        calls.push(options.body);
        return {
          data: { rows: [{ certificate_number: '400213', student_name: 'S', course_name: 'MIT Scratch' }] },
          error: null,
        };
      },
    },
  };
  const outcome = await lookupCertificates(client, 'number', ' 400213bt ');
  assert.equal(outcome.kind, 'results');
  assert.deepEqual(calls, [{ certificate_number: '400213bt' }]);
});

await test('serial search reports unavailable when the function is absent', async () => {
  assert.deepEqual(
    await lookupCertificates({ rpc: async () => ({ data: [], error: null }) }, 'number', '400213'),
    { kind: 'unavailable' },
  );
});

await test('maps a per-source throttle refusal to its own state, not to "unavailable"', async () => {
  const client = {
    functions: {
      invoke: async () => ({ data: null, error: { message: 'too many requests', context: { status: 429 } } }),
    },
  };
  assert.deepEqual(await lookupCertificates(client, 'number', '400213'), { kind: 'throttled' });
  assert.equal(isThrottleRefusal('too many verification attempts for this value; try again later'), true);
  assert.equal(isThrottleRefusal('public certificate lookup is not enabled'), false);
});

await test('reports not_found for an empty result set', async () => {
  const client = { functions: { invoke: async () => ({ data: { rows: [] }, error: null }) } };
  assert.deepEqual(await lookupCertificates(client, 'number', '400999'), { kind: 'not_found' });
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

await test('a number the function cannot read is bad input, not a service outage', async () => {
  // Live defect, 2026-12-19: the deployed function answers 400 for a value it
  // cannot read as a certificate number, and every non-429 refusal was mapped to
  // "unavailable". A visitor typing CERT-2024-001 was told online verification
  // was down. 400 now has its own state.
  const serial = fakeFunctions(() => ({
    data: null,
    error: { message: 'Edge Function returned a non-2xx status code', context: { status: 400 } },
  }));
  assert.deepEqual(await lookupCertificates(serial.client, 'number', 'CERT-2024-001'), { kind: 'invalid' });

  const nationalId = fakeFunctions(() => ({
    data: null,
    error: { message: 'Edge Function returned a non-2xx status code', context: { status: 400 } },
  }));
  assert.deepEqual(await lookupCertificates(nationalId.client, 'national-id', '12345'), { kind: 'invalid' });
});

await test('a genuine backend failure still reads as unavailable', async () => {
  for (const status of [500, 502, 503, 404]) {
    const { client } = fakeFunctions(() => ({
      data: null,
      error: { message: 'Edge Function returned a non-2xx status code', context: { status } },
    }));
    assert.deepEqual(await lookupCertificates(client, 'number', '400213'), { kind: 'unavailable' });
  }
  // No status at all: the request never reached the function.
  const network = fakeFunctions(() => ({ data: null, error: { message: 'Failed to send a request to the Edge Function' } }));
  assert.deepEqual(await lookupCertificates(network.client, 'national-id', '29001011234567'), { kind: 'unavailable' });
});

await test('a placement certificate code is recognised, a serial is not', () => {
  // The placement test mints ten characters from an alphabet without I, L, O, 0
  // or 1; the academic serial is four to ten digits with an optional MK suffix.
  assert.equal(isPlacementCertificateCode('TGSN5JSC9S'), true);
  assert.equal(isPlacementCertificateCode('tgsn5jsc9s'), true, 'case is not the visitor’s problem');
  assert.equal(isPlacementCertificateCode('  TGSN5JSC9S  '), true);
  // A certificate link that ends in a slash still names its certificate.
  assert.equal(normalisePlacementCertificateCode('TGSN5JSC9S/'), 'TGSN5JSC9S');
  assert.equal(normalisePlacementCertificateCode(' tgsn5jsc9s// '), 'TGSN5JSC9S');
  assert.equal(normalisePlacementCertificateCode(undefined), '');
  assert.equal(normalisePlacementCertificateCode(null), '');
  assert.equal(isPlacementCertificateCode(normalisePlacementCertificateCode('TGSN5JSC9S/')), true);
  // A code that names no certificate is not offered to a crawler; a code that
  // does, and a lookup that could not answer, stay indexable.
  assert.equal(certificateRobotsDirective('missing'), 'noindex, follow');
  assert.equal(certificateRobotsDirective('ready'), 'index, follow');
  assert.equal(certificateRobotsDirective('loading'), 'index, follow');
  assert.equal(certificateRobotsDirective('error'), 'index, follow');
  assert.equal(isPlacementCertificateCode('400213'), false);
  assert.equal(isPlacementCertificateCode('400213BT'), false);
  assert.equal(isPlacementCertificateCode('29001011234567'), false, 'a national ID is not a placement code');
  assert.equal(isPlacementCertificateCode('TGSN5JSC9'), false, 'nine characters is not a code');
  assert.equal(isPlacementCertificateCode('TGSN5JSC9SI'), false, 'I is not in the alphabet');
  assert.equal(isPlacementCertificateCode('TGSN5JSC9SL'), false, 'L is not in the alphabet');
  assert.equal(isPlacementCertificateCode('TGSN5JSC9SO'), false, 'O is not in the alphabet');
  assert.equal(isPlacementCertificateCode('TGSN5JSC9S0'), false, 'zero is not in the alphabet');
  assert.equal(isPlacementCertificateCode('TGSN5JSC9S1'), false, 'one is not in the alphabet');
});

await test('the recogniser accepts exactly the alphabet the placement test mints from', () => {
  // Not the comment's word for it: the alphabet is the string in the placement
  // function, and every character of it is tried here in both directions.
  const MINTING_ALPHABET = PLACEMENT_CODE_ALPHABET;
  const all = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  for (const ch of all) {
    const accepted = isPlacementCertificateCode(ch.repeat(10));
    assert.equal(accepted, MINTING_ALPHABET.includes(ch), `character ${ch} disagrees with the minting alphabet`);
  }
  assert.equal(MINTING_ALPHABET.length, 31, 'the alphabet is 23 letters and 8 digits');
});

console.log(results.join('\n'));
console.log(`\n${results.length} unit cases PASSED`);
