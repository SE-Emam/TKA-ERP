// The certificate issuance screen's pure rules.
//
// Owner-approved 2026-12-24: the printed name is English, and the certificate
// shows the issue date in the language of the page that opened it. Both are
// small rules with a wrong-answer cost (an Arabic name typed into an English
// certificate, a date that renders as "Invalid Date"), so they are tested away
// from React.
//
// Run with: node --experimental-strip-types tests/unit/certificateIssue.test.ts
import assert from 'node:assert/strict';
import { formatIssueDate, printableNameFrom } from '../../src/features/certificates/certificateIssue.ts';

const results: string[] = [];
function test(name: string, fn: () => void) {
  fn();
  results.push(`PASS ${name}`);
}

test('an English display name is offered as the printed name', () => {
  assert.equal(printableNameFrom('Ahmed Mohamed'), 'Ahmed Mohamed');
  assert.equal(printableNameFrom('  Nour El-Din  '), 'Nour El-Din');
  assert.equal(printableNameFrom("Ayman O'Neil"), "Ayman O'Neil");
});

test('a name that cannot be printed in English is not offered', () => {
  assert.equal(printableNameFrom('أحمد محمد'), '');
  assert.equal(printableNameFrom('Ahmed 2'), '');
  assert.equal(printableNameFrom(''), '');
  assert.equal(printableNameFrom('   '), '');
});

test('a date renders in the page language', () => {
  const english = formatIssueDate('2026-12-24T10:00:00Z', 'en');
  assert.match(english, /2026/);
  assert.equal(formatIssueDate(null, 'en'), '—');
  assert.equal(formatIssueDate('not a date', 'en'), '—');
});

console.log(results.join('\n'));
console.log(`\n${results.length} unit cases PASSED`);
