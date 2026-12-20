// Unit tests for the browser-side photo preparation and the fourteen digits.
//
// The canvas step itself needs a browser; what is tested here is everything
// around it: which files are refused before an upload, the size a photo is
// re-encoded to, and the shape of the base64 body.
//
// Run with: node --experimental-strip-types tests/unit/photoPreparation.test.ts
import assert from 'node:assert/strict';
import {
  MAX_EDGE,
  MAX_PHOTO_BYTES,
  dataUrlToBase64,
  nationalIdProblem,
  photoFileProblem,
  targetSize,
} from '../../src/features/student/photoPreparation.ts';

let pass = 0;
const ok = (label: string) => { pass += 1; console.log('PASS', label); };
const LATIN = /[A-Za-z]/;

// --- what the picker returned --------------------------------------------
assert.equal(photoFileProblem({ type: 'image/jpeg', size: 900_000 }, 'ar'), null);
assert.equal(photoFileProblem({ type: 'image/png', size: 100 }, 'en'), null);
assert.equal(photoFileProblem({ type: 'image/webp', size: MAX_PHOTO_BYTES }, 'ar'), null);
ok('the three accepted types pass at any size up to the limit');

assert.match(photoFileProblem({ type: 'application/pdf', size: 1000 }, 'ar') ?? '', /صورة/);
assert.match(photoFileProblem({ type: 'image/gif', size: 1000 }, 'en') ?? '', /not an image/);
assert.match(photoFileProblem({ type: 'image/jpeg', size: MAX_PHOTO_BYTES + 1 }, 'ar') ?? '', /2 ميجابايت/);
assert.equal(LATIN.test(photoFileProblem({ type: 'image/jpeg', size: MAX_PHOTO_BYTES + 1 }, 'ar') ?? ''), false);
ok('a wrong type and an oversized file are refused, in words a parent can act on');

// --- the size it is re-encoded to ----------------------------------------
assert.deepEqual(targetSize(4000, 3000), { width: 1024, height: 768 });
assert.deepEqual(targetSize(3000, 4000), { width: 768, height: 1024 });
assert.deepEqual(targetSize(800, 600), { width: 800, height: 600 }, 'a small photo is never upscaled');
assert.deepEqual(targetSize(MAX_EDGE, MAX_EDGE), { width: MAX_EDGE, height: MAX_EDGE });
assert.deepEqual(targetSize(0, 0), { width: 0, height: 0 });
ok('the longest edge becomes 1024, the ratio holds, and nothing is upscaled');

// --- the fourteen digits -------------------------------------------------
assert.equal(nationalIdProblem('29901011234567', 'ar'), null);
assert.match(nationalIdProblem('2990101123456', 'ar') ?? '', /14/, 'thirteen digits is refused');
assert.match(nationalIdProblem('299010112345678', 'ar') ?? '', /14/, 'fifteen digits is refused');
assert.match(nationalIdProblem('', 'ar') ?? '', /14/);
assert.match(nationalIdProblem('2990101123456', 'en') ?? '', /14 digits/);
assert.match(nationalIdProblem('123', 'ar') ?? '', /14/);
assert.equal(LATIN.test(nationalIdProblem('123', 'ar') ?? ''), false);
ok('an empty, short or long number is refused with the same plain sentence');

// --- the base64 body -----------------------------------------------------
const good = 'data:image/jpeg;base64,AAAA';
assert.equal(dataUrlToBase64(good), 'AAAA');
assert.equal(dataUrlToBase64('data:image/jpeg;base64,'), null);
assert.equal(dataUrlToBase64('not-a-data-url'), null);
assert.equal(dataUrlToBase64('data:text/plain;base64,AAAA'), null);
ok('only an image data URL yields a body');

console.log(`${pass} photo-preparation cases PASSED`);
