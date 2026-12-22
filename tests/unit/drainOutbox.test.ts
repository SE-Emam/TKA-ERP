// The rules of the outbox drain (decision 4, completed 2026-12-22).
//
// What matters here is what the drain does NOT do: it does not claim a row when
// the mail credentials are missing, it does not mark a row sent that no mailbox
// accepted, and it does not burn five attempts on a send that could never
// happen. The evidence is the recorded calls, not the words.
//
// Run with: node --experimental-strip-types tests/unit/drainOutbox.test.ts
import assert from 'node:assert/strict';
import {
  buildMessage,
  drainOutbox,
  errorCodeFor,
  type DrainPorts,
  type OutboxRow,
} from '../../supabase/functions/drain-notification-outbox/handler.ts';

const results: string[] = [];
async function test(name: string, fn: () => Promise<void> | void) {
  await fn();
  results.push(`PASS ${name}`);
}

function row(overrides: Partial<OutboxRow> = {}): OutboxRow {
  return {
    id: 'row-1',
    recipient_id: '11111111-1111-4111-8111-111111111111',
    template_key: 'absence_excuse_submitted',
    channel: 'email',
    payload: { subject: 'عذر جديد', body: 'تم تقديم عذر لطالب في مجموعتك.' },
    attempts: 0,
    ...overrides,
  };
}

function harness(rows: OutboxRow[], options: { configured?: boolean; address?: string | null; failSend?: boolean } = {}) {
  const calls: string[] = [];
  const marks: Array<{ id: string; ok: boolean; code?: string | null }> = [];
  const ports: DrainPorts = {
    configured: options.configured ?? true,
    claim: async (limit) => {
      calls.push(`claim:${limit}`);
      return rows;
    },
    resolveAddress: async () => {
      calls.push('address');
      return options.address === undefined ? 'reviewer@tka.test' : options.address;
    },
    send: async (to, subject) => {
      calls.push(`send:${to}:${subject}`);
      if (options.failSend) throw new Error('recipient rejected');
    },
    mark: async (id, ok, code) => {
      calls.push(`mark:${ok ? 'sent' : 'failed'}`);
      marks.push({ id, ok, code: code ?? null });
    },
  };
  return { ports, calls, marks };
}

await test('no credentials: nothing is claimed and nothing is marked', async () => {
  const { ports, calls } = harness([row()], { configured: false });
  const result = await drainOutbox(ports);
  assert.equal(result.reason, 'mail_not_configured');
  assert.equal(result.claimed, 0);
  assert.deepEqual(calls, []);
});

await test('a sent row is marked sent', async () => {
  const { ports, marks } = harness([row()]);
  const result = await drainOutbox(ports, 5);
  assert.equal(result.sent, 1);
  assert.deepEqual(marks, [{ id: 'row-1', ok: true, code: null }]);
});

await test('the batch size asked for is the batch size claimed', async () => {
  const { ports, calls } = harness([row()]);
  await drainOutbox(ports, 7);
  assert.equal(calls[0], 'claim:7');
});

await test('a failed send is marked with a code, and the next row still goes', async () => {
  const { ports, marks } = harness([row(), row({ id: 'row-2' })], { failSend: true });
  const result = await drainOutbox(ports);
  assert.equal(result.failed, 2);
  assert.equal(result.sent, 0);
  assert.equal(marks[0].code, 'send_rejected');
});

await test('an email row with no address is not sent and says so', async () => {
  const { ports, calls, marks } = harness([row()], { address: null });
  const result = await drainOutbox(ports);
  assert.equal(result.failed, 1);
  assert.ok(!calls.some((c) => c.startsWith('send:')));
  assert.equal(marks[0].code, 'no_address');
});

await test('a channel this drain does not send is skipped, not failed blind', async () => {
  const { ports, calls, marks } = harness([row({ channel: 'whatsapp' })]);
  const result = await drainOutbox(ports);
  assert.equal(result.skipped, 1);
  assert.equal(result.failed, 0);
  assert.ok(!calls.some((c) => c.startsWith('send:')));
  assert.equal(marks[0].code, 'channel_not_drained');
});

await test('a row with no subject or body is refused, never sent empty', async () => {
  const { ports, calls, marks } = harness([row({ payload: { subject: '  ', body: '' } })]);
  const result = await drainOutbox(ports);
  assert.equal(result.failed, 1);
  assert.ok(!calls.some((c) => c.startsWith('send:')));
  assert.equal(marks[0].code, 'payload_incomplete');
});

await test('a message is built from the payload, and an empty one is refused', () => {
  assert.deepEqual(buildMessage(row()), { subject: 'عذر جديد', text: 'تم تقديم عذر لطالب في مجموعتك.' });
  assert.equal(buildMessage(row({ payload: { subject: 'x' } })), null);
});

await test('the error code stored is a code, not the server reply', () => {
  assert.equal(errorCodeFor(new Error('connection timeout')), 'send_timeout');
  assert.equal(errorCodeFor(new Error('recipient rejected')), 'send_rejected');
  assert.equal(errorCodeFor(new Error('boom')), 'send_failed');
});

console.log(results.join('\n'));
console.log(`\n${results.length} passed`);
