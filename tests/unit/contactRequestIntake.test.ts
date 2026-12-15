// Unit tests for the guardian contact intake edge function (gate readiness).
// The gate, the counter, the insert and the notification are injected stubs: no
// Deno, no hosted project, no webhook and no network.
// Run with: node --experimental-strip-types tests/unit/contactRequestIntake.test.ts
import assert from 'node:assert/strict';
import {
  createContactRequestHandler,
  type IntakeDeps,
  type Stage,
} from '../../supabase/functions/contact-request/handler.ts';
import {
  buildNotification,
  notificationHasPersonalData,
  sendNotification,
} from '../../supabase/functions/contact-request/notify.ts';
import {
  normalizePhone,
  validateContactRequest,
} from '../../supabase/functions/contact-request/payload.ts';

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

const VALID = {
  guardian_name: 'أم أحمد',
  phone: '+20 100 000 0000',
  locale: 'ar',
  consent_given: true,
};

// ---------------------------------------------------------------------------
// Payload
// ---------------------------------------------------------------------------

await test('accepts a valid request and normalises the phone and name', () => {
  const out = validateContactRequest({ ...VALID, guardian_name: '  أم   أحمد ' });
  assert.equal(out.ok, true);
  if (!out.ok) return;
  assert.equal(out.row.phone, '+201000000000');
  assert.equal(out.row.guardian_name, 'أم أحمد');
  assert.equal(out.row.status, 'new');
  assert.equal(out.row.locale, 'ar');
});

await test('refuses a request without consent, a bad phone, a bad name or a bad locale', () => {
  assert.equal(validateContactRequest({ ...VALID, consent_given: false }).ok, false);
  assert.equal(validateContactRequest({ ...VALID, phone: '123' }).ok, false);
  assert.equal(validateContactRequest({ ...VALID, phone: '1234567890123456' }).ok, false);
  assert.equal(validateContactRequest({ ...VALID, guardian_name: 'A' }).ok, false);
  assert.equal(validateContactRequest({ ...VALID, guardian_name: 'Ahmed 2' }).ok, false);
  assert.equal(validateContactRequest({ ...VALID, locale: 'fr' }).ok, false);
  assert.equal(validateContactRequest({ ...VALID, course_id: 'not-a-uuid' }).ok, false);
  assert.equal(validateContactRequest(null).ok, false);
});

await test('keeps a national ID out of the intake entirely', () => {
  const out = validateContactRequest({ ...VALID, national_id: '29901011234567' });
  assert.equal(out.ok, true);
  if (!out.ok) return;
  assert.equal(JSON.stringify(out.row).includes('29901011234567'), false);
  assert.deepEqual(Object.keys(out.row).sort(), [
    'consent_given',
    'course_id',
    'guardian_name',
    'locale',
    'phone',
    'status',
  ]);
});

await test('phone normalisation keeps a leading plus and drops formatting', () => {
  assert.equal(normalizePhone('+20 (100) 000-0000'), '+201000000000');
  assert.equal(normalizePhone('01000000000'), '01000000000');
  assert.equal(normalizePhone('abc'), null);
});

// ---------------------------------------------------------------------------
// Notification
// ---------------------------------------------------------------------------

await test('the notification carries no name and no phone', () => {
  const payload = buildNotification({ id: 'r1', course_id: null, locale: 'ar', created_at: '2026-12-15T00:00:00Z' });
  assert.equal(notificationHasPersonalData(payload), false);
  const text = JSON.stringify(payload);
  assert.equal(text.includes('أم أحمد'), false);
  assert.equal(text.includes('201000000000'), false);
});

await test('notification outcomes: skipped without a webhook, sent, failed, never thrown', async () => {
  const payload = buildNotification({ id: 'r1' });
  assert.equal(await sendNotification(null, payload), 'skipped');
  assert.equal(await sendNotification('https://example.test/hook', payload, async () => ({ ok: true })), 'sent');
  assert.equal(await sendNotification('https://example.test/hook', payload, async () => ({ ok: false })), 'failed');
  assert.equal(
    await sendNotification('https://example.test/hook', payload, async () => {
      throw new Error('network down');
    }),
    'failed',
  );
});

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

interface Harness {
  handle: (req: Request) => Promise<Response>;
  inserted: unknown[];
  logs: Stage[];
}

function harness(overrides: Partial<IntakeDeps> = {}): Harness {
  const inserted: unknown[] = [];
  const logs: Stage[] = [];
  const deps: IntakeDeps = {
    configured: true,
    maxPerSource: 10,
    readGate: async () => true,
    recordSource: async () => 1,
    insert: async (row) => {
      inserted.push(row);
      return { id: 'request-1', created_at: '2026-12-15T00:00:00Z' };
    },
    notify: async () => 'skipped',
    log: (stage) => logs.push(stage),
    sourceOf: () => '203.0.113.7',
    hashSourceOf: async () => new Uint8Array(32).fill(1),
    ...overrides,
  };
  return { handle: createContactRequestHandler(deps), inserted, logs };
}

function post(body: unknown): Request {
  return new Request('https://example.test/contact-request', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

await test('refuses a non-POST request and an unconfigured function', async () => {
  assert.equal((await harness().handle(new Request('https://example.test', { method: 'GET' }))).status, 405);
  assert.equal((await harness({ configured: false }).handle(post(VALID))).status, 503);
});

await test('refuses an invalid payload without inserting', async () => {
  const h = harness();
  assert.equal((await h.handle(post('{nope'))).status, 400);
  assert.equal((await h.handle(post({ ...VALID, consent_given: false }))).status, 400);
  assert.equal(h.inserted.length, 0);
});

await test('refuses while the gate is closed, before any counter or insert', async () => {
  let counted = 0;
  const h = harness({
    readGate: async () => false,
    recordSource: async () => {
      counted += 1;
      return 1;
    },
  });
  const res = await h.handle(post(VALID));
  assert.equal(res.status, 409);
  assert.equal(counted, 0, 'a closed gate must not consume an allowance');
  assert.equal(h.inserted.length, 0);
  assert.deepEqual(h.logs, ['gate:closed']);
});

await test('treats an unreadable gate as closed', async () => {
  const h = harness({
    readGate: async () => {
      throw new Error('gate unavailable');
    },
  });
  assert.equal((await h.handle(post(VALID))).status, 409);
  assert.equal(h.inserted.length, 0);
});

await test('refuses over the per-source allowance without inserting', async () => {
  const h = harness({ maxPerSource: 10, recordSource: async () => 11 });
  assert.equal((await h.handle(post(VALID))).status, 429);
  assert.equal(h.inserted.length, 0);
});

await test('a counter that cannot be written refuses rather than opening the door', async () => {
  const h = harness({
    recordSource: async () => {
      throw new Error('counter down');
    },
  });
  assert.equal((await h.handle(post(VALID))).status, 429);
  assert.equal(h.inserted.length, 0);
});

await test('records the request and answers 201', async () => {
  const h = harness();
  const res = await h.handle(post(VALID));
  assert.equal(res.status, 201);
  assert.deepEqual(JSON.parse(await res.text()), { ok: true });
  assert.equal(h.inserted.length, 1);
  assert.deepEqual(h.logs, ['insert:ok', 'notify:skipped']);
});

await test('a failed insert is reported without echoing the phone', async () => {
  const h = harness({
    insert: async () => {
      throw new Error('insert refused for +201000000000');
    },
  });
  const res = await h.handle(post(VALID));
  assert.equal(res.status, 502);
  assert.equal((await res.text()).includes('201000000000'), false);
  assert.deepEqual(h.logs, ['insert:failed']);
});

await test('a notification failure does not fail the request', async () => {
  const h = harness({ notify: async () => 'failed' });
  const res = await h.handle(post(VALID));
  assert.equal(res.status, 201);
  assert.deepEqual(h.logs, ['insert:ok', 'notify:failed']);
});

await test('no log line ever contains the phone or the name', async () => {
  const h = harness({ notify: async () => 'sent' });
  await h.handle(post(VALID));
  const joined = h.logs.join(' ');
  assert.equal(joined.includes('201000000000'), false);
  assert.equal(joined.includes('أم'), false);
});

console.log(results.join('\n'));
console.log(`\n${results.length} unit cases PASSED`);
