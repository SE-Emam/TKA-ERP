// Level names: Arabic on Arabic pages, English on English pages, and the same
// name on the certificate the student prints (owner decision 2026-12-21).
//
// The UX report (finding 6) found "المستوى الثالث — Future Tech Communicator" on an
// Arabic page. The interface names became Arabic-only, but the printed
// certificate kept a second table, so finding ع-٤ found the Arabic certificate
// still reading «المستوى الثاني — Tech Explorer» while the result screen a click
// earlier read «المستوى الثاني — المستكشف التقني». The second table is gone: the
// certificate reads the same names the screen does.
//
// Run with: node --experimental-strip-types tests/unit/placementLevels.test.ts
import assert from 'node:assert/strict';
import * as levels from '../../src/features/placement-test/placementLevels.ts';
import { LEVEL_NAMES } from '../../src/features/placement-test/placementLevels.ts';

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
  }
});

check('the Arabic name carries no Latin letters', () => {
  for (const band of BANDS) {
    const name = LEVEL_NAMES[band].ar;
    assert.match(name, /[\u0600-\u06FF]/, `${band}: Arabic name has no Arabic`);
    assert.doesNotMatch(name, /[A-Za-z]/, `${band}: Arabic name carries Latin letters: ${name}`);
  }
});

check('the English name carries no Arabic', () => {
  for (const band of BANDS) {
    const name = LEVEL_NAMES[band].en;
    assert.match(name, /[A-Za-z]/, `${band}: English name has no English`);
    assert.doesNotMatch(name, /[\u0600-\u06FF]/, `${band}: English name carries Arabic: ${name}`);
  }
});

check('the Arabic names are the ones the result screen prints', () => {
  // Pinned literally: the certificate now shows these on the Arabic page, so a
  // "tidy-up" here changes a document a parent already printed.
  assert.equal(LEVEL_NAMES.A1.ar, 'المستوى الأول — البداية في الإنجليزية التقنية');
  assert.equal(LEVEL_NAMES.A2.ar, 'المستوى الثاني — المستكشف التقني');
  assert.equal(LEVEL_NAMES.B1.ar, 'المستوى الثالث — المتواصل التقني');
  assert.equal(LEVEL_NAMES.B2.ar, 'المستوى الرابع — المحترف التقني');
});

check('there is one name table, so the certificate cannot drift from the screen', () => {
  assert.equal(
    'CERTIFICATE_LEVEL_NAMES' in levels,
    false,
    'a second certificate table came back; the certificate would stop matching the result screen',
  );
});

console.log(`\n${checks} checks passed.`);
