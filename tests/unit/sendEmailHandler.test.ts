// Unit tests for the send-email request path (security review 2026-12-14,
// finding A3). Identity, role and mail delivery are injected stubs: no Deno, no
// SMTP server and no network target is involved.
// Run with: node --experimental-strip-types tests/unit/sendEmailHandler.test.ts
import assert from 'node:assert/strict';
import { createSendEmailHandler, type SendEmailDeps } from '../../supabase/functions/send-email/handler.ts';
import type { Caller } from '../../supabase/functions/send-email/message.ts';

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

const FROM = 'no-reply@example.test';
const VALID_BODY = { to: 'guardian@example.test', subject: 'TKA update', text: 'Hello.' };
const ADMIN: Caller = { id: 'user-admin', isAdmin: true };
const NON_ADMIN: Caller = { id: 'user-supervisor', isAdmin: false };

interface Harness {
  handle: (req: Request) => Promise<Response>;
  delivered: { to: string; data: string }[];
  logs: string[];
}

function harness(overrides: Partial<SendEmailDeps> = {}): Harness {
  const delivered: { to: string; data: string }[] = [];
  const logs: string[] = [];
  const deps: SendEmailDeps = {
    configured: true,
    from: FROM,
    authenticate: async () => ADMIN,
    deliver: async (to, data) => {
      delivered.push({ to, data });
    },
    log: (stage) => {
      logs.push(stage);
    },
    ...overrides,
  };
  return { handle: createSendEmailHandler(deps), delivered, logs };
}

function post(body: unknown, headers: Record<string, string> = { Authorization: 'Bearer test-token' }): Request {
  return new Request('https://example.test/functions/v1/send-email', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

// ---------------------------------------------------------------------------
// Refusals never reach the mail step
// ---------------------------------------------------------------------------

await test('a non-POST request is refused and never reaches mail', async () => {
  const h = harness();
  const res = await h.handle(new Request('https://example.test/send-email', { method: 'GET' }));
  assert.equal(res.status, 405);
  assert.equal(h.delivered.length, 0);
});

await test('an unconfigured deployment is refused and never reaches mail', async () => {
  const h = harness({ configured: false });
  const res = await h.handle(post(VALID_BODY));
  assert.equal(res.status, 503);
  assert.equal(h.delivered.length, 0);
});

await test('a caller with no session is refused before any payload work', async () => {
  const h = harness({ authenticate: async () => null });
  const res = await h.handle(post(VALID_BODY));
  assert.equal(res.status, 401);
  assert.equal(h.delivered.length, 0);
  assert.deepEqual(h.logs, ['authenticate:failed']);
});

await test('an authentication failure is refused, not surfaced', async () => {
  const h = harness({
    authenticate: async () => {
      throw new Error('token expired for user-admin');
    },
  });
  const res = await h.handle(post(VALID_BODY));
  assert.equal(res.status, 401);
  assert.equal(h.delivered.length, 0);
  const body = (await res.json()) as { error: string };
  assert.equal(body.error, 'missing or invalid session');
  assert.equal(JSON.stringify(body).includes('token expired'), false);
  assert.deepEqual(h.logs, ['authenticate:failed']);
});

await test('a signed-in non-administrator is refused and never reaches mail', async () => {
  const h = harness({ authenticate: async () => NON_ADMIN });
  const res = await h.handle(post(VALID_BODY));
  assert.equal(res.status, 403);
  assert.equal(h.delivered.length, 0);
  assert.deepEqual(h.logs, ['authorise:denied']);
});

await test('a revoked administrator cannot send (is_admin() answers false)', async () => {
  // After migration 20261218000000 a revoked role stops satisfying is_admin(),
  // so the function receives isAdmin: false for that caller. The request must
  // be refused before the mail step.
  const h = harness({ authenticate: async () => ({ id: 'user-former-admin', isAdmin: false }) });
  const res = await h.handle(post(VALID_BODY));
  assert.equal(res.status, 403);
  assert.equal(h.delivered.length, 0);
  assert.deepEqual(h.logs, ['authorise:denied']);
});

await test('an administrator record with no user id is refused', async () => {
  const h = harness({ authenticate: async () => ({ id: null, isAdmin: true }) });
  const res = await h.handle(post(VALID_BODY));
  assert.equal(res.status, 401);
  assert.equal(h.delivered.length, 0);
});

await test('malformed JSON is refused and never reaches mail', async () => {
  const h = harness();
  const res = await h.handle(post('{"to":'));
  assert.equal(res.status, 400);
  assert.equal(h.delivered.length, 0);
  assert.deepEqual(h.logs, ['payload:rejected']);
});

await test('an invalid recipient is refused and never reaches mail', async () => {
  const h = harness();
  const res = await h.handle(post({ ...VALID_BODY, to: 'a@example.test,b@example.test' }));
  assert.equal(res.status, 400);
  assert.equal(h.delivered.length, 0);
  assert.deepEqual(h.logs, ['payload:rejected']);
});

await test('a delivery failure is reported without echoing the mail server', async () => {
  const h = harness({
    deliver: async () => {
      throw new Error('535 authentication failed for no-reply@example.test');
    },
  });
  const res = await h.handle(post(VALID_BODY));
  assert.equal(res.status, 502);
  const body = (await res.json()) as { ok: boolean; error: string };
  assert.equal(body.ok, false);
  assert.equal(body.error, 'message could not be sent');
  assert.equal(JSON.stringify(body).includes('535'), false);
  assert.deepEqual(h.logs, ['deliver:failed']);
});

// ---------------------------------------------------------------------------
// The permitted case does reach the mail step, exactly once
// ---------------------------------------------------------------------------

await test('an administrator sending a valid message delivers once', async () => {
  const h = harness();
  const res = await h.handle(post(VALID_BODY));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
  assert.equal(h.delivered.length, 1);
  assert.equal(h.delivered[0].to, 'guardian@example.test');
  assert.ok(h.delivered[0].data.includes('\r\nTo: guardian@example.test\r\n'));
  assert.ok(h.delivered[0].data.endsWith('\r\n.\r\n'));
  assert.deepEqual(h.logs, []);
});

await test('logs use fixed stage categories only', async () => {
  const h = harness({
    authenticate: async () => {
      throw new Error('raw dependency text');
    },
  });
  await h.handle(post(VALID_BODY));
  for (const stage of h.logs) {
    assert.match(stage, /^(authenticate|authorise|payload|deliver):[a-z]+$/);
    assert.equal(stage.includes('raw dependency text'), false);
  }
});

console.log(results.join('\n'));
console.log(`\n${results.length} unit cases PASSED`);
