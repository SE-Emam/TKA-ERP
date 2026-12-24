// Unit tests for the issue-certificate-google request path (finding G5).
// Identity, the grant check and the upstream forward are injected stubs: no
// Deno, no Apps Script endpoint and no network target is involved.
// Run with: node --experimental-strip-types tests/unit/issueCertificateHandler.test.ts
import assert from 'node:assert/strict';
import {
  createIssueCertificateHandler,
  type IssueDeps,
  type Stage,
} from '../../supabase/functions/issue-certificate-google/handler.ts';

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

const ID = '29901011234567';
const VALID = {
  Name: 'Ahmed Mohamed',
  ID,
  Date: '2026-03',
  Program: 'Python',
  Level: 'Level One',
  MK: 'BT',
  Serial: '400226',
};

interface Harness {
  handle: (req: Request) => Promise<Response>;
  forwarded: URLSearchParams[];
  logs: Stage[];
}

function harness(overrides: Partial<IssueDeps> = {}): Harness {
  const forwarded: URLSearchParams[] = [];
  const logs: Stage[] = [];
  const deps: IssueDeps = {
    configured: true,
    authenticate: async () => ({ id: 'user-admin' }),
    authorise: async () => true,
    forward: async (params) => {
      forwarded.push(params);
      return { ok: true };
    },
    log: (stage) => logs.push(stage),
    ...overrides,
  };
  return { handle: createIssueCertificateHandler(deps), forwarded, logs };
}

function post(body: unknown): Request {
  return new Request('https://example.test/issue-certificate-google', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer stub' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

await test('refuses a non-POST request before anything else', async () => {
  const h = harness();
  const res = await h.handle(new Request('https://example.test', { method: 'GET' }));
  assert.equal(res.status, 405);
  assert.equal(h.forwarded.length, 0);
});

await test('refuses when the issuer is not configured', async () => {
  const h = harness({ configured: false });
  const res = await h.handle(post(VALID));
  assert.equal(res.status, 503);
  assert.equal(h.forwarded.length, 0);
});

await test('refuses a caller with no session and never forwards', async () => {
  const h = harness({ authenticate: async () => null });
  const res = await h.handle(post(VALID));
  assert.equal(res.status, 401);
  assert.equal(h.forwarded.length, 0);
  assert.deepEqual(h.logs, ['authenticate:failed']);
});

await test('refuses a caller without the certificate-issue grant', async () => {
  const h = harness({ authorise: async () => false });
  const res = await h.handle(post(VALID));
  assert.equal(res.status, 403);
  assert.equal(h.forwarded.length, 0);
  assert.deepEqual(h.logs, ['authorise:denied']);
});

await test('treats a failing grant check as a refusal', async () => {
  const h = harness({
    authorise: async () => {
      throw new Error('rpc unavailable');
    },
  });
  const res = await h.handle(post(VALID));
  assert.equal(res.status, 403);
  assert.equal(h.forwarded.length, 0);
});

await test('refuses invalid JSON and an invalid payload without forwarding', async () => {
  const h = harness();
  assert.equal((await h.handle(post('{not json'))).status, 400);
  assert.equal((await h.handle(post({ ...VALID, ID: '123' }))).status, 400);
  assert.equal(h.forwarded.length, 0);
});

await test('forwards exactly the six sheet fields in contract order', async () => {
  const h = harness();
  const res = await h.handle(post({ ...VALID, SN: '400226', admin: true }));
  assert.equal(res.status, 200);
  assert.equal(h.forwarded.length, 1);
  const params = h.forwarded[0];
  assert.deepEqual([...params.keys()], ['Name', 'ID', 'Date', 'Program', 'Level', 'MK', 'Serial']);
  assert.equal(params.get('ID'), ID);
  assert.equal(params.has('SN'), false);
  assert.equal(params.has('admin'), false);
});

await test('the success response carries no field value, and no national ID', async () => {
  const h = harness();
  const res = await h.handle(post(VALID));
  const text = await res.text();
  assert.equal(text.includes(ID), false);
  assert.equal(text.includes('Ahmed'), false);
  assert.deepEqual(JSON.parse(text), { ok: true });
});

await test('reports an upstream refusal as a failure without echoing it', async () => {
  const h = harness({ forward: async () => ({ ok: false }) });
  const res = await h.handle(post(VALID));
  assert.equal(res.status, 502);
  const text = await res.text();
  assert.equal(text.includes(ID), false);
  assert.deepEqual(h.logs, ['upstream:failed']);
});

await test('reports a thrown forward as a failure and logs no value', async () => {
  const h = harness({
    forward: async () => {
      throw new Error(`upstream said no for ${ID}`);
    },
  });
  const res = await h.handle(post(VALID));
  assert.equal(res.status, 502);
  assert.deepEqual(h.logs, ['upstream:failed']);
  assert.equal(h.logs.join(' ').includes(ID), false);
});

console.log(results.join('\n'));
console.log(`\n${results.length} unit cases PASSED`);
