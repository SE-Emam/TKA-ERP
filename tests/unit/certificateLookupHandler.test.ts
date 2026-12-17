// Unit tests for the certificate-lookup edge function path (finding A11,
// option A). Counters, crypto and the database call are injected stubs: no
// Deno, no hosted project, no network.
// Run with: node --experimental-strip-types tests/unit/certificateLookupHandler.test.ts
import assert from 'node:assert/strict';
import {
  createCertificateLookupHandler,
  toPublicRows,
  type LookupDeps,
  type Stage,
} from '../../supabase/functions/certificate-lookup/handler.ts';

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

const ID = '29901011234567';
const HMAC = new Uint8Array(32).fill(3);

interface Harness {
  handle: (req: Request) => Promise<Response>;
  lookups: Uint8Array[];
  serials: string[];
  logs: Stage[];
  recorded: Uint8Array[];
}

function harness(overrides: Partial<LookupDeps> = {}): Harness {
  const lookups: Uint8Array[] = [];
  const serials: string[] = [];
  const logs: Stage[] = [];
  const recorded: Uint8Array[] = [];
  const deps: LookupDeps = {
    configured: true,
    maxPerSource: 20,
    recordSource: async (hash) => {
      recorded.push(hash);
      return 1;
    },
    computeHmac: async () => HMAC,
    lookup: async (hmac) => {
      lookups.push(hmac);
      return [
        {
          certificate_number: 'SYNTHETIC-CERT-001',
          student_name: 'Synthetic Student A',
          course_name: 'Demo Course',
          issued_at: '2026-03-04T00:00:00+00:00',
          document_url: null,
          national_id: 'should never leave the database',
          score: 87,
        },
      ];
    },
    lookupBySerial: async (serial) => {
      serials.push(serial);
      return [
        {
          certificate_number: serial,
          student_name: 'Synthetic Student L',
          course_name: 'MIT Scratch',
          issued_at: '2021-05-01T00:00:00+00:00',
          document_url: 'https://drive.example.test/legacy.pdf',
          national_id_hmac: 'should never leave the database',
        },
      ];
    },
    log: (stage) => logs.push(stage),
    sourceOf: () => '203.0.113.7',
    ...overrides,
  };
  return { handle: createCertificateLookupHandler(deps), lookups, serials, logs, recorded };
}

function post(body: unknown): Request {
  return new Request('https://example.test/certificate-lookup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

await test('refuses a non-POST request', async () => {
  const h = harness();
  assert.equal((await h.handle(new Request('https://example.test', { method: 'GET' }))).status, 405);
  assert.equal(h.lookups.length, 0);
});

await test('refuses when the keys are not configured', async () => {
  const h = harness({ configured: false });
  assert.equal((await h.handle(post({ national_id: ID }))).status, 503);
  assert.equal(h.lookups.length, 0);
});

await test('refuses an invalid body or a value that is not fourteen digits', async () => {
  const h = harness();
  assert.equal((await h.handle(post('{nope'))).status, 400);
  assert.equal((await h.handle(post({}))).status, 400);
  assert.equal((await h.handle(post({ national_id: '12345' }))).status, 400);
  assert.equal(h.lookups.length, 0);
  assert.equal(h.recorded.length, 0, 'an invalid value must not even be counted');
});

await test('refuses when the source is unknown, before any lookup', async () => {
  const h = harness({ sourceOf: () => null });
  const res = await h.handle(post({ national_id: ID }));
  assert.equal(res.status, 429);
  assert.equal(h.lookups.length, 0);
  assert.deepEqual(h.logs, ['throttle:refused']);
});

await test('refuses over the per-source allowance, before any lookup', async () => {
  const h = harness({ maxPerSource: 20, recordSource: async () => 21 });
  const res = await h.handle(post({ national_id: ID }));
  assert.equal(res.status, 429);
  assert.equal(h.lookups.length, 0);
});

await test('a counter that cannot be written refuses rather than opening the door', async () => {
  const h = harness({
    recordSource: async () => {
      throw new Error('counter down');
    },
  });
  assert.equal((await h.handle(post({ national_id: ID }))).status, 429);
  assert.equal(h.lookups.length, 0);
});

await test('answers with only the four PUB-04 fields and never the national ID', async () => {
  const h = harness();
  const res = await h.handle(post({ national_id: ID }));
  assert.equal(res.status, 200);
  const text = await res.text();
  assert.equal(text.includes(ID), false);
  assert.equal(text.includes('national_id'), false);
  assert.equal(text.includes('score'), false);
  const parsed = JSON.parse(text);
  assert.equal(parsed.rows.length, 1);
  assert.deepEqual(Object.keys(parsed.rows[0]).sort(), [
    'certificate_number',
    'course_name',
    'issued_at',
    'student_name',
  ]);
  // The database row still carries document_url in this fixture: it must not
  // reach the response, on either path.
  assert.equal(text.includes('document_url'), false);
  assert.equal(text.includes('drive.example.test'), false);
});

await test('passes the HMAC, never the plaintext, to the database call', async () => {
  const h = harness();
  await h.handle(post({ national_id: ID }));
  assert.equal(h.lookups.length, 1);
  assert.deepEqual([...h.lookups[0]], [...HMAC]);
});

await test('reports a failed lookup without echoing anything', async () => {
  const h = harness({
    lookup: async () => {
      throw new Error(`database said no for ${ID}`);
    },
  });
  const res = await h.handle(post({ national_id: ID }));
  assert.equal(res.status, 502);
  assert.equal((await res.text()).includes(ID), false);
  assert.deepEqual(h.logs, ['lookup:failed']);
});

await test('no log line ever contains the national ID', async () => {
  const h = harness();
  await h.handle(post({ national_id: ID }));
  assert.equal(h.logs.join(' ').includes(ID), false);
  assert.deepEqual(h.logs, ['lookup:answered']);
});

await test('drops rows without a certificate number and tolerates a single row', () => {
  assert.equal(toPublicRows([{ student_name: 'x' }]).length, 0);
  assert.equal(toPublicRows({ certificate_number: 'A', student_name: 'x' }).length, 1);
  assert.equal(toPublicRows(null).length, 0);
});


await test('a serial is normalised and answered from the serial path', async () => {
  const h = harness();
  const res = await h.handle(post({ certificate_number: ' 400213bt ' }));
  assert.equal(res.status, 200);
  const body = (await res.json()) as { rows: Array<Record<string, unknown>> };
  assert.equal(body.rows.length, 1);
  assert.equal(body.rows[0].certificate_number, '400213BT');
  assert.equal(body.rows[0].course_name, 'MIT Scratch');
  assert.deepEqual(h.serials, ['400213BT']);
  assert.equal(h.lookups.length, 0, 'the serial path must not compute an HMAC');
  assert.ok(!('national_id_hmac' in body.rows[0]), 'only PUB-04 fields may leave the function');
});

await test('a bare serial is accepted', async () => {
  const h = harness();
  const res = await h.handle(post({ certificate_number: '400194' }));
  assert.equal(res.status, 200);
  assert.deepEqual(h.serials, ['400194']);
});

await test('a malformed serial is refused before any lookup', async () => {
  const h = harness();
  for (const bad of ['', 'abc', '400213B T!', '400213BTTTTTTT', '12', '400213-1', 400213]) {
    const res = await h.handle(post({ certificate_number: bad }));
    assert.equal(res.status, 400, `expected 400 for ${String(bad)}`);
  }
  assert.equal(h.serials.length, 0);
  assert.equal(h.recorded.length, 0, 'a refused payload must not even count against the source');
});

await test('the per-source limit covers serial search too', async () => {
  const h = harness({ maxPerSource: 2, recordSource: async () => 3 });
  const res = await h.handle(post({ certificate_number: '400213' }));
  assert.equal(res.status, 429);
  assert.equal(h.serials.length, 0, 'a refused source must not reach the database');
});

await test('a failed serial lookup is a 502 with no value echoed', async () => {
  const h = harness({
    lookupBySerial: async () => {
      throw new Error('lookup unavailable');
    },
  });
  const res = await h.handle(post({ certificate_number: '400213' }));
  assert.equal(res.status, 502);
  const text = JSON.stringify(await res.json());
  assert.ok(!text.includes('400213'));
});

console.log(`${results.length} unit cases PASSED`);
