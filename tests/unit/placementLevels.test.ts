// Level names: Arabic on Arabic pages, English on English pages, and the
// printed certificate exactly as it has always read (owner decision 2026-12-20).
//
// The UX report (finding 6) found "المستوى الثالث — Future Tech Communicator" on an
// Arabic page and on a certificate. The interface names are now Arabic only; the
// certificate keeps its own table so a document already issued does not change.
//
// Run with: node --experimental-strip-types tests/unit/placementLevels.test.ts
import assert from 'node:assert/strict';
import {
  CERTIFICATE_LEVEL_NAMES,
  LEVEL_NAMES,
} from '../../src/features/placement-test/placementLevels.ts';

let checks = 0;
function check(name: string, run: () => void) {
  run();
  checks += 1;
  console.log(`ok ${checks} - ${name}`);
}

const BANDS = ['A1', 'A2', 'B1', 'B2'] as const;

check('every band has a name in both languages', () => {
  for (const band of BANDS) {
    assert.ok(LEVEL_NAMES[band].ar.length > 3, `${band} has no Arabic name`);
    assert.ok(LEVEL_NAMES[band].en.length > 3, `${band} has no English name`);
    assert.ok(CERTIFICATE_LEVEL_NAMES[band].ar.length > 3, `${band} certificate Arabic name missing`);
    assert.ok(CERTIFICATE_LEVEL_NAMES[band].en.length > 3, `${band} certificate English name missing`);
  }
});

check('the Arabic interface name carries no Latin letters', () => {
  for (const band of BANDS) {
    const name = LEVEL_NAMES[band].ar;
    assert.match(name, /[\u0600-\u06FF]/, `${band}: Arabic name has no Arabic`);
    assert.doesNotMatch(name, /[A-Za-z]/, `${band}: Arabic name carries Latin letters: ${name}`);
  }
});

check('the English interface name carries no Arabic', () => {
  for (const band of BANDS) {
    const name = LEVEL_NAMES[band].en;
    assert.match(name, /[A-Za-z]/, `${band}: English name has no English`);
    assert.doesNotMatch(name, /[\u0600-\u06FF]/, `${band}: English name carries Arabic: ${name}`);
  }
});

check('the certificate wording is the wording it has always printed', () => {
  // Pinned literally: if anyone "tidies" these, an already-issued certificate
  // would read differently from the day it was printed.
  assert.equal(CERTIFICATE_LEVEL_NAMES.A1.ar, 'المستوى الأول — Tech English Starter');
  assert.equal(CERTIFICATE_LEVEL_NAMES.A2.ar, 'المستوى الثاني — Tech Explorer');
  assert.equal(CERTIFICATE_LEVEL_NAMES.B1.ar, 'المستوى الثالث — Future Tech Communicator');
  assert.equal(CERTIFICATE_LEVEL_NAMES.B2.ar, 'المستوى الرابع — Tech Professional');
  assert.equal(CERTIFICATE_LEVEL_NAMES.A1.en, 'Level 1 — Tech English Starter');
  assert.equal(CERTIFICATE_LEVEL_NAMES.B2.en, 'Level 4 — Tech Professional');
});

check('the interface name and the certificate name are allowed to differ', () => {
  const differs = BANDS.some((band) => LEVEL_NAMES[band].ar !== CERTIFICATE_LEVEL_NAMES[band].ar);
  assert.equal(differs, true, 'the two tables collapsed into one; the certificate would change with the interface');
});

console.log(`\n${checks} checks passed.`);
