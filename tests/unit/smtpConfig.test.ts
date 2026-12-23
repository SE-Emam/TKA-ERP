// The mail settings both sending functions read from the environment
// (2026-12-23: the Gmail path was retired in favour of the provider's SMTP).
//
// What matters here is the trap this change is meant to close: the SMTP
// username authenticates the connection, and the sender address is a separate
// setting. They were the same string under Gmail, and on the new provider they
// are not, so a sender built from the username is a message the server refuses -
// at send time, on a live notification, with nothing in the row to explain it.
//
// The last test reads the two functions' own sources. That is deliberate: it is
// the only way to assert that the coupling has not come back in a file that no
// unit test imports.
//
// Run with: node --experimental-strip-types tests/unit/smtpConfig.test.ts
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import {
  SMTP_ENV_NAMES,
  mailFromCommand,
  readSmtpSettings,
  type SmtpSettings,
} from '../../supabase/functions/_shared/smtpConfig.ts';

const results: string[] = [];
function test(name: string, fn: () => void) {
  fn();
  results.push(`PASS ${name}`);
}

/** A complete environment, as the operator would set it on hosted. */
const COMPLETE: Record<string, string> = {
  SMTP_HOST: 'smtp.provider.test',
  SMTP_USER: 'resend',
  SMTP_PASS: 're_test_key',
  MESSAGING_FROM_ADDRESS: 'info@tka-egypt.com',
};

function env(overrides: Record<string, string | undefined> = {}) {
  const map: Record<string, string | undefined> = { ...COMPLETE, ...overrides };
  return (name: string) => map[name];
}

// ---------------------------------------------------------------------------
// Reading the four settings
// ---------------------------------------------------------------------------

test('all four settings are read from the environment', () => {
  const settings = readSmtpSettings(env());
  assert.deepEqual(settings, {
    host: 'smtp.provider.test',
    user: 'resend',
    pass: 're_test_key',
    from: 'info@tka-egypt.com',
  });
});

test('the four names are exactly the four the functions document', () => {
  assert.deepEqual([...SMTP_ENV_NAMES], [
    'SMTP_HOST',
    'SMTP_USER',
    'SMTP_PASS',
    'MESSAGING_FROM_ADDRESS',
  ]);
});

// ---------------------------------------------------------------------------
// The sender is not the username
// ---------------------------------------------------------------------------

test('the sender is MESSAGING_FROM_ADDRESS even when the username is not an address', () => {
  const settings = readSmtpSettings(env());
  assert.ok(settings);
  assert.equal(settings.user, 'resend');
  assert.equal(settings.from, 'info@tka-egypt.com');
  assert.notEqual(settings.from, settings.user);
});

test('the envelope sender carries the address, never the username', () => {
  const settings = readSmtpSettings(env());
  assert.ok(settings);
  const command = mailFromCommand(settings);
  assert.equal(command, 'MAIL FROM:<info@tka-egypt.com>');
  assert.equal(command.includes('resend'), false);
});

test('a username that happens to be an address is still not the sender', () => {
  // The old Gmail shape, kept as a case: both values are addresses and only one
  // of them is the sender. Reading the sender from the username would pass a
  // naive test and send the wrong envelope.
  const settings = readSmtpSettings(
    env({ SMTP_USER: 'academy@gmail.test', MESSAGING_FROM_ADDRESS: 'info@tka-egypt.com' }),
  );
  assert.ok(settings);
  assert.equal(settings.user, 'academy@gmail.test');
  assert.equal(mailFromCommand(settings), 'MAIL FROM:<info@tka-egypt.com>');
});

// ---------------------------------------------------------------------------
// Fail closed: no defaults, no fallback, no partial configuration
// ---------------------------------------------------------------------------

test('nothing set at all: no settings, not a default host or sender', () => {
  assert.equal(readSmtpSettings(() => undefined), null);
});

test('each setting missing on its own is a refusal', () => {
  for (const name of SMTP_ENV_NAMES) {
    const settings = readSmtpSettings(env({ [name]: undefined }));
    assert.equal(settings, null, `${name} missing should read as no settings`);
  }
});

test('a missing sender is not filled in from the username', () => {
  const settings = readSmtpSettings(env({ MESSAGING_FROM_ADDRESS: undefined }));
  assert.equal(settings, null);
});

test('an empty or whitespace-only value counts as missing', () => {
  for (const name of SMTP_ENV_NAMES) {
    assert.equal(readSmtpSettings(env({ [name]: '' })), null, `${name} empty`);
    assert.equal(readSmtpSettings(env({ [name]: '   ' })), null, `${name} blank`);
  }
});

test('surrounding whitespace on a pasted secret is stripped', () => {
  const settings = readSmtpSettings(
    env({ SMTP_PASS: '  re_test_key\n', SMTP_HOST: ' smtp.provider.test ' }),
  );
  assert.ok(settings);
  assert.equal(settings.pass, 're_test_key');
  assert.equal(settings.host, 'smtp.provider.test');
});

test('the settings object is exactly the four fields: no host or port defaults leak in', () => {
  const settings = readSmtpSettings(env());
  assert.ok(settings);
  assert.deepEqual(Object.keys(settings).sort(), ['from', 'host', 'pass', 'user']);
});

// ---------------------------------------------------------------------------
// The two functions cannot reintroduce the old coupling unnoticed
// ---------------------------------------------------------------------------

const FUNCTIONS = ['send-email', 'drain-notification-outbox'];
const ROOT = fileURLToPath(new URL('../../supabase/functions/', import.meta.url));

function sourcesIn(directory: string): Array<{ name: string; text: string }> {
  const dir = join(ROOT, directory);
  return readdirSync(dir)
    .filter((name) => name.endsWith('.ts'))
    .map((name) => ({ name: `${directory}/${name}`, text: readFileSync(join(dir, name), 'utf8') }));
}

const SOURCES = FUNCTIONS.flatMap(sourcesIn);

test('the two functions were found, so the source checks are not vacuous', () => {
  assert.equal(SOURCES.length >= 4, true);
  for (const name of FUNCTIONS) {
    assert.ok(SOURCES.some((file) => file.name === `${name}/index.ts`), `${name}/index.ts`);
  }
});

test('no function still names the retired Gmail settings or host', () => {
  for (const file of SOURCES) {
    assert.equal(/GMAIL_USER|GMAIL_APP_PASSWORD|smtp\.gmail\.com/i.test(file.text), false, file.name);
  }
});

test('the envelope sender is built only by the shared helper', () => {
  // A literal MAIL FROM line in a function is where a sender can be wired to
  // the wrong variable, so there must be none: the helper owns that line.
  for (const file of SOURCES) {
    assert.equal(file.text.includes('MAIL FROM:<'), false, `${file.name} builds its own envelope sender`);
  }
});

test('both functions read their mail settings through the shared module', () => {
  for (const name of FUNCTIONS) {
    const index = SOURCES.find((file) => file.name === `${name}/index.ts`);
    assert.ok(index, `${name}/index.ts`);
    assert.ok(index.text.includes("from '../_shared/smtpConfig.ts'"), `${name} imports smtpConfig`);
    assert.ok(index.text.includes('readSmtpSettings('), `${name} reads the settings`);
    assert.ok(index.text.includes('mailFromCommand('), `${name} uses the shared envelope sender`);
  }
});

test('the port is unchanged: implicit TLS on 465 in both functions', () => {
  for (const name of FUNCTIONS) {
    const index = SOURCES.find((file) => file.name === `${name}/index.ts`);
    assert.ok(index, `${name}/index.ts`);
    assert.equal(/Deno\.connectTls\(\{ hostname: settings\.host, port: 465 \}\)/.test(index.text), true, name);
  }
});

const typed: SmtpSettings | null = readSmtpSettings(env());
assert.ok(typed);

console.log(results.join('\n'));
console.log(`\n${results.length} passed`);
