// Unit tests for the certificate-lookup CORS surface (2026-12-16).
//
// The live failure this covers: the function answered only POST, so the browser's
// OPTIONS preflight got 405 and never sent the real request. These cases drive
// the handler with injected collaborators, so no Deno, no network and no hosted
// project is involved.
//
// Run with: node --experimental-strip-types tests/unit/certificateLookupCors.test.ts
import assert from 'node:assert/strict';
import { createCertificateLookupHandler, type LookupDeps } from '../../supabase/functions/certificate-lookup/handler.ts';
import { ALLOWED_ORIGIN, ALLOWED_HEADERS } from '../../supabase/functions/_shared/cors.ts';

const results: string[] = [];
async function test(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    results.push(`PASS ${name}`);
  } catch (err) {
    results.push(`FAIL ${name}: ${(err as Error).message}`);
    throw err;
  }
}

const SITE = 'https://tka-egypt.com';
const SERIAL_ROW = {
  certificate_number: '400213',
  student_name: 'Synthetic Student',
  course_name: 'Techno Math',
  issued_at: '2026-06-01',
  document_url: 'https://example.invalid/cert.pdf',
};

interface Harness {
  handle: (req: Request) => Promise<Response>;
  counts: { recordSource: number; lookups: number };
}

function makeHandler(overrides: Partial<LookupDeps> = {}, serialRows: unknown[] = [SERIAL_ROW]): Harness {
  const counts = { recordSource: 0, lookups: 0 };
  const deps: LookupDeps = {
    configured: true,
    maxPerSource: 20,
    recordSource: async () => { counts.recordSource += 1; return counts.recordSource; },
    computeHmac: async () => new Uint8Array([1, 2, 3]),
    lookup: async () => [],
    lookupBySerial: async () => { counts.lookups += 1; return serialRows; },
    log: () => {},
    sourceOf: () => '203.0.113.10',
    ...overrides,
  };
  return { handle: createCertificateLookupHandler(deps), counts };
}

function preflight(origin: string | null): Request {
  const headers: Record<string, string> = {
    'Access-Control-Request-Method': 'POST',
    'Access-Control-Request-Headers': 'authorization, apikey, content-type, x-client-info',
  };
  if (origin) headers.origin = origin;
  return new Request('https://project.supabase.co/functions/v1/certificate-lookup', { method: 'OPTIONS', headers });
}

function post(body: unknown, origin: string | null = SITE): Request {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (origin) headers.origin = origin;
  return new Request('https://project.supabase.co/functions/v1/certificate-lookup', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

await test('a preflight from the site answers 204 with the allow headers', async () => {
  const { handle, counts } = makeHandler();
  const res = await handle(preflight(SITE));
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), ALLOWED_ORIGIN);
  assert.equal(res.headers.get('Access-Control-Allow-Methods'), 'POST, OPTIONS');
  const allowHeaders = (res.headers.get('Access-Control-Allow-Headers') || '').toLowerCase();
  for (const name of ['content-type', 'apikey', 'authorization', 'x-client-info']) {
    assert.ok(allowHeaders.includes(name), `allow-headers is missing ${name}`);
  }
  assert.equal(await res.text(), '');
  // A preflight must not consume the rate limit or run a lookup.
  assert.equal(counts.recordSource, 0);
  assert.equal(counts.lookups, 0);
});

await test('a preflight from another origin gets no allow-origin', async () => {
  const { handle } = makeHandler();
  const res = await handle(preflight('https://evil.example'));
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), null);
});

await test('400213 returns its certificate row with the CORS headers', async () => {
  const { handle } = makeHandler();
  const res = await handle(post({ certificate_number: '400213' }));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), ALLOWED_ORIGIN);
  const body = await res.json() as { rows: Array<Record<string, unknown>> };
  assert.equal(body.rows.length, 1);
  assert.equal(body.rows[0].certificate_number, '400213');
});

await test('400194 returns an empty result, not an error', async () => {
  const { handle } = makeHandler({}, []);
  const res = await handle(post({ certificate_number: '400194' }));
  assert.equal(res.status, 200);
  const body = await res.json() as { rows: unknown[] };
  assert.deepEqual(body.rows, []);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), ALLOWED_ORIGIN);
});

await test('an unknown code keeps the same public message and gains CORS', async () => {
  const { handle } = makeHandler();
  const res = await handle(post({ certificate_number: '!!!' }));
  assert.equal(res.status, 400);
  const body = await res.json() as { error: string };
  assert.equal(body.error, 'invalid request');
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), ALLOWED_ORIGIN);
});

await test('the rate limit still fires, with CORS headers', async () => {
  const { handle } = makeHandler({ maxPerSource: 2, recordSource: async () => 3 });
  const res = await handle(post({ certificate_number: '400213' }));
  assert.equal(res.status, 429);
  const body = await res.json() as { error: string };
  assert.equal(body.error, 'too many requests');
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), ALLOWED_ORIGIN);
});

await test('an unconfigured function still refuses, with CORS headers', async () => {
  const { handle } = makeHandler({ configured: false });
  const res = await handle(post({ certificate_number: '400213' }));
  assert.equal(res.status, 503);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), ALLOWED_ORIGIN);
});

await test('a GET is still refused, and the refusal is readable', async () => {
  const { handle } = makeHandler();
  const res = await handle(new Request('https://project.supabase.co/functions/v1/certificate-lookup', {
    method: 'GET', headers: { origin: SITE },
  }));
  assert.equal(res.status, 405);
  const body = await res.json() as { error: string };
  assert.equal(body.error, 'method not allowed');
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), ALLOWED_ORIGIN);
});

await test('a server-side call with no origin still works', async () => {
  const { handle } = makeHandler();
  const res = await handle(post({ certificate_number: '400213' }, null));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), ALLOWED_ORIGIN);
});

console.log(`${results.length} unit cases PASSED`);
