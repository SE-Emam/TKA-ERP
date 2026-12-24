// Unit tests for the certificate-issuance payload rules (finding G5).
// The contract under test is the sheet's column order: Name | ID | Date |
// Program | Level | MK. No Deno, no Apps Script endpoint, no network.
// Run with: node --experimental-strip-types tests/unit/issueCertificatePayload.test.ts
import assert from 'node:assert/strict';
import {
  ISSUE_FIELDS,
  MAX_FIELD_LENGTH,
  toScriptParams,
  validateIssuePayload,
} from '../../supabase/functions/issue-certificate-google/payload.ts';

const results: string[] = [];
function test(name: string, fn: () => void) {
  try {
    fn();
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
  // The number the database minted. The sheet prints it and never makes one.
  Serial: '400226',
};

await test('accepts the six sheet fields and returns them in contract order', () => {
  const out = validateIssuePayload(VALID);
  assert.equal(out.ok, true);
  if (!out.ok) return;
  assert.deepEqual(Object.keys(out.fields), [...ISSUE_FIELDS]);
  assert.equal(out.fields.Name, 'Ahmed Mohamed');
  assert.equal(out.fields.MK, 'BT');
});

await test('trims surrounding whitespace', () => {
  const out = validateIssuePayload({ ...VALID, Name: '  Ahmed Mohamed  ', MK: ' BT ' });
  assert.equal(out.ok, true);
  if (!out.ok) return;
  assert.equal(out.fields.Name, 'Ahmed Mohamed');
  assert.equal(out.fields.MK, 'BT');
});

await test('refuses a name with digits or symbols', () => {
  assert.equal(validateIssuePayload({ ...VALID, Name: 'Ahmed 2' }).ok, false);
  assert.equal(validateIssuePayload({ ...VALID, Name: 'Ahmed <script>' }).ok, false);
  assert.equal(validateIssuePayload({ ...VALID, Name: 'A' }).ok, false);
});

await test('refuses a national ID that is not exactly fourteen digits', () => {
  for (const bad of ['2990101123456', '299010112345678', '2990101123456a', '', '   ']) {
    const out = validateIssuePayload({ ...VALID, ID: bad });
    assert.equal(out.ok, false, `ID ${JSON.stringify(bad)} should be refused`);
  }
});

await test('refuses a date that is not a calendar month', () => {
  for (const bad of ['2026-13', '2026-00', '03/2026', '2026-3', '']) {
    assert.equal(validateIssuePayload({ ...VALID, Date: bad }).ok, false, bad);
  }
  assert.equal(validateIssuePayload({ ...VALID, Date: '2026-01' }).ok, true);
});

await test('refuses empty, over-long or control-bearing programme values', () => {
  assert.equal(validateIssuePayload({ ...VALID, Program: '' }).ok, false);
  assert.equal(validateIssuePayload({ ...VALID, Program: 'x'.repeat(MAX_FIELD_LENGTH + 1) }).ok, false);
  assert.equal(validateIssuePayload({ ...VALID, Level: 'Level\nOne' }).ok, false);
  assert.equal(validateIssuePayload({ ...VALID, MK: '-' }).ok, false);
});

await test('ignores unknown keys and never forwards them', () => {
  const out = validateIssuePayload({ ...VALID, admin: true, SN: '400226', extra: 'x' });
  assert.equal(out.ok, true);
  if (!out.ok) return;
  assert.deepEqual(Object.keys(out.fields).sort(), [...ISSUE_FIELDS].sort());
  const params = toScriptParams(out.fields);
  assert.equal(params.has('admin'), false);
  assert.equal(params.has('SN'), false);
  assert.deepEqual([...params.keys()], [...ISSUE_FIELDS]);
});

await test('refuses a body that is not an object', () => {
  for (const bad of [null, undefined, 'string', 42, [VALID]]) {
    assert.equal(validateIssuePayload(bad).ok, false);
  }
});

await test('a refusal never repeats the national ID', () => {
  const out = validateIssuePayload({ ...VALID, ID: '2990101123456' });
  assert.equal(out.ok, false);
  if (out.ok) return;
  assert.equal(out.error.includes('2990101123456'), false);
  assert.equal(/2990/.test(out.error), false);
});


await test('refuses a request with no serial, because the sheet no longer mints one', () => {
  const { Serial, ...withoutSerial } = VALID;
  const out = validateIssuePayload(withoutSerial);
  assert.equal(out.ok, false);
  if (out.ok) return;
  assert.equal(out.error, 'invalid Serial');
});

await test('refuses a serial that is not six digits', () => {
  for (const bad of ['40022', '4002266', 'CERT-400226', '']) {
    const out = validateIssuePayload({ ...VALID, Serial: bad });
    assert.equal(out.ok, false, `expected ${JSON.stringify(bad)} to be refused`);
  }
});

await test('forwards the serial to the script', () => {
  const out = validateIssuePayload(VALID);
  assert.equal(out.ok, true);
  if (!out.ok) return;
  assert.equal(toScriptParams(out.fields).get('Serial'), '400226');
});

console.log(results.join('\n'));
console.log(`\n${results.length} unit cases PASSED`);
