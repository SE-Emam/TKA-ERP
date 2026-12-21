// The date of birth an Egyptian national ID carries, and what may be read from it.
//
// What this file holds: the derivation itself, the structural checks that reject
// a number, the check digit that never rejects, and the age rule the rest of the
// system already uses (a birthday that has not arrived yet this year does not
// count).
//
// Run with: node --experimental-strip-types tests/unit/egyptianNationalId.test.ts
import assert from 'node:assert/strict';
import { ageInCompletedYears, parseEgyptianNationalId } from '../../supabase/functions/_shared/egyptianNationalId.ts';

const results: string[] = [];
function test(name: string, fn: () => void) {
  fn();
  results.push(`PASS ${name}`);
}

const TODAY = new Date('2026-12-21T00:00:00Z');

// 2 99 01 01 12 3456 7 — born 1999-01-01, governorate 12.
const VALID = '29901011234567';

test('a correct number yields its date of birth', () => {
  const parsed = parseEgyptianNationalId(VALID, TODAY);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.ok && parsed.birthDate, '1999-01-01');
});

test('a two-thousands number yields a two-thousands date', () => {
  const parsed = parseEgyptianNationalId('31502021234567', TODAY);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.ok && parsed.birthDate, '2015-02-02');
});

test('a number that is not fourteen digits is refused', () => {
  for (const bad of ['123', '', '2990101123456', '299010112345678', 'abcdefghijklmn']) {
    assert.equal(parseEgyptianNationalId(bad, TODAY).ok, false, `accepted ${bad}`);
  }
});

test('a number with a century digit the numbering does not use is refused', () => {
  assert.equal(parseEgyptianNationalId('19901011234567', TODAY).ok, false);
  assert.equal(parseEgyptianNationalId('49901011234567', TODAY).ok, false);
});

test('an impossible date is refused, not rounded', () => {
  for (const bad of ['29902301234567', '29904311234567', '29902291234567', '29900001234567']) {
    const parsed = parseEgyptianNationalId(bad, TODAY);
    assert.equal(parsed.ok, false, `accepted ${bad}`);
    assert.equal(parsed.ok === false && parsed.reason, 'impossible_date', `wrong reason for ${bad}`);
  }
});

test('a date in the future is refused', () => {
  const parsed = parseEgyptianNationalId('32712211234567', TODAY);
  assert.equal(parsed.ok, false);
  assert.equal(parsed.ok === false && parsed.reason, 'impossible_date');
});

test('a governorate code the numbering does not use is refused', () => {
  assert.equal(parseEgyptianNationalId('29901019934567', TODAY).ok, false);
});

test('the check digit is a signal and never rejects a well-formed number', () => {
  const parsed = parseEgyptianNationalId(VALID, TODAY);
  assert.equal(parsed.ok, true, 'a well-formed number must not be rejected on the check digit');
  // The signal is reported either way, so a caller can log or flag it.
  assert.equal(typeof (parsed.ok && parsed.checkDigitHolds), 'boolean');
});

test('age counts completed years only, the rule the form already uses', () => {
  assert.equal(ageInCompletedYears('1999-01-01', new Date('2026-12-21T00:00:00Z')), 27);
  assert.equal(ageInCompletedYears('1999-12-31', new Date('2026-12-21T00:00:00Z')), 26);
  assert.equal(ageInCompletedYears('2015-12-21', new Date('2026-12-21T00:00:00Z')), 11);
  assert.equal(ageInCompletedYears('2015-12-22', new Date('2026-12-21T00:00:00Z')), 10);
  assert.equal(ageInCompletedYears('not-a-date'), null);
});

console.log(results.join('\n'));
console.log(`\n${results.length} unit cases PASSED`);
