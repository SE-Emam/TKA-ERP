// Unit tests for the send-email function rules (security review 2026-12-14,
// finding A3). No Deno, no SMTP server and no network: the rules under test are
// pure functions.
// Run with: node --experimental-strip-types tests/unit/sendEmailValidation.test.ts
import assert from 'node:assert/strict';
import {
  authoriseSender,
  prepareMessage,
  toSmtpData,
  MAX_BODY_LENGTH,
  MAX_SUBJECT_LENGTH,
} from '../../supabase/functions/send-email/message.ts';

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
const validBody = { to: 'guardian@example.test', subject: 'TKA update', text: 'Hello.' };

// ---------------------------------------------------------------------------
// Caller authorisation
// ---------------------------------------------------------------------------

await test('refuses a caller with no session', () => {
  const out = authoriseSender(null);
  assert.equal(out.ok, false);
  if (!out.ok) assert.equal(out.status, 401);
});

await test('refuses a caller object with no user id', () => {
  const out = authoriseSender({ id: null, isAdmin: true });
  assert.equal(out.ok, false);
  if (!out.ok) assert.equal(out.status, 401);
});

await test('refuses a signed-in caller who is not an administrator', () => {
  const out = authoriseSender({ id: 'u-1', isAdmin: false });
  assert.equal(out.ok, false);
  if (!out.ok) {
    assert.equal(out.status, 403);
    assert.equal(out.error, 'not authorized to send mail');
  }
});

await test('permits an administrator', () => {
  assert.deepEqual(authoriseSender({ id: 'u-1', isAdmin: true }), { ok: true });
});

// ---------------------------------------------------------------------------
// Payload validation
// ---------------------------------------------------------------------------

await test('refuses a payload that is not an object', () => {
  for (const bad of [null, undefined, 'text', 42, [], [validBody]]) {
    const out = prepareMessage(bad, FROM);
    assert.equal(out.ok, false);
  }
});

await test('refuses a missing recipient', () => {
  const out = prepareMessage({ subject: 'x', text: 'y' }, FROM);
  assert.equal(out.ok, false);
  if (!out.ok) assert.equal(out.status, 400);
});

await test('refuses a recipient carrying a line break', () => {
  for (const to of ['a@example.test\r\nBcc: evil@example.test', 'a@example.test\n', 'a@\r.example.test']) {
    const out = prepareMessage({ ...validBody, to }, FROM);
    assert.equal(out.ok, false, `accepted recipient ${JSON.stringify(to)}`);
  }
});

await test('refuses a recipient list or a recipient with extra syntax', () => {
  for (const to of [
    'a@example.test,b@example.test',
    'a@example.test; b@example.test',
    'A <a@example.test>',
    'a@example.test b@example.test',
    'a@example',
    'not-an-address',
  ]) {
    const out = prepareMessage({ ...validBody, to }, FROM);
    assert.equal(out.ok, false, `accepted recipient ${JSON.stringify(to)}`);
  }
});

await test('refuses an over-long recipient', () => {
  const to = `${'a'.repeat(250)}@example.test`;
  const out = prepareMessage({ ...validBody, to }, FROM);
  assert.equal(out.ok, false);
});

await test('accepts a single normal recipient and uses it verbatim in the header', () => {
  const out = prepareMessage({ ...validBody, to: '  guardian@example.test  ' }, FROM);
  assert.equal(out.ok, true);
  if (out.ok) {
    assert.equal(out.to, 'guardian@example.test');
    assert.ok(out.data.includes('\r\nTo: guardian@example.test\r\n'));
  }
});

await test('refuses a subject carrying a line break or a control character', () => {
  for (const subject of ['Hello\r\nBcc: evil@example.test', 'Hello\nX-Injected: 1', 'Hi\u0000there']) {
    const out = prepareMessage({ ...validBody, subject }, FROM);
    assert.equal(out.ok, false, `accepted subject ${JSON.stringify(subject)}`);
  }
});

await test('refuses an empty or over-long subject', () => {
  assert.equal(prepareMessage({ ...validBody, subject: '   ' }, FROM).ok, false);
  assert.equal(prepareMessage({ ...validBody, subject: 'a'.repeat(MAX_SUBJECT_LENGTH + 1) }, FROM).ok, false);
});

await test('refuses a missing, over-long or NUL-bearing body', () => {
  assert.equal(prepareMessage({ to: validBody.to, subject: 'x' }, FROM).ok, false);
  assert.equal(prepareMessage({ ...validBody, text: 'a'.repeat(MAX_BODY_LENGTH + 1) }, FROM).ok, false);
  assert.equal(prepareMessage({ ...validBody, text: 'ok\u0000' }, FROM).ok, false);
});

// ---------------------------------------------------------------------------
// SMTP DATA construction
// ---------------------------------------------------------------------------

await test('builds exactly one header block and one end-of-data marker', () => {
  const out = prepareMessage(validBody, FROM);
  assert.equal(out.ok, true);
  if (!out.ok) return;

  const headerBlock = out.data.split('\r\n\r\n')[0];
  assert.equal(
    headerBlock,
    [
      `From: ${FROM}`,
      'To: guardian@example.test',
      'Subject: TKA update',
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: 8bit',
    ].join('\r\n'),
  );
  assert.ok(out.data.endsWith('\r\n.\r\n'));
  assert.equal(out.data.split('\r\n.\r\n').length - 1, 1);
});

await test('dot-stuffs a body line so it cannot end the message early', () => {
  const text = 'Hello\r\n.\r\nMAIL FROM:<other@example.test>\r\n';
  const out = prepareMessage({ ...validBody, text }, FROM);
  assert.equal(out.ok, true);
  if (!out.ok) return;
  assert.ok(out.data.includes('\r\n..\r\nMAIL FROM:'), 'the dot line was not stuffed');
  assert.equal(out.data.includes('\r\n.\r\nMAIL FROM:'), false, 'an unstuffed dot line survived');
});

await test('normalises bare line endings before stuffing', () => {
  assert.equal(toSmtpData('a\n.b'), 'a\r\n..b');
  assert.equal(toSmtpData('a\r.b'), 'a\r\n..b');
  assert.equal(toSmtpData('a\r\nb'), 'a\r\nb');
});

await test('a body that is only a dot cannot terminate the message', () => {
  const out = prepareMessage({ ...validBody, text: '.' }, FROM);
  assert.equal(out.ok, true);
  if (!out.ok) return;
  assert.equal(out.data.split('\r\n.\r\n').length - 1, 1);
  assert.ok(out.data.includes('\r\n..\r\n.\r\n'));
});

console.log(results.join('\n'));
console.log(`\n${results.length} unit cases PASSED`);
