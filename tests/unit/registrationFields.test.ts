// Unit tests for the registration field rules and the age message.
//
// Approved plan rev 7 (2026-12-20): D7 (two name fields, each validated in its
// own script), D2 (offline shown and marked not available), and the age message
// from section 2 — the age and the band in the family's language, then what to
// do about it, with no Latin characters inside the Arabic.
//
// Run with: node --experimental-strip-types tests/unit/registrationFields.test.ts
import assert from 'node:assert/strict';
import {
  ARABIC_PROGRAMME_NAMES,
  ageBandMessage,
  arabicNameError,
  isStudyMode,
  isStudyPrivacy,
  programmeLabel,
} from '../../src/lib/registrationFields.ts';

let pass = 0;
const ok = (label: string) => { pass += 1; console.log('PASS', label); };

const ARABIC_NAME = 'أحمد محمد حسن';
const LATIN = /[A-Za-z]/;

// --- the Arabic name rule --------------------------------------------------
assert.equal(arabicNameError(ARABIC_NAME, 'ar'), '');
assert.equal(arabicNameError('  ' + ARABIC_NAME + '  ', 'ar'), '');
assert.equal(arabicNameError('عبد الرحمن محمد', 'ar'), '');
assert.equal(arabicNameError('أحمد-محمد', 'ar'), '');
ok('an Arabic name with two parts is accepted, with or without surrounding spaces');

assert.equal(arabicNameError('', 'ar'), 'الاسم بالعربي مطلوب.');
assert.equal(arabicNameError('', 'en'), 'The Arabic name is required.');
ok('an empty field gets its own sentence in both languages');

assert.match(arabicNameError('Ahmed Mohamed', 'ar'), /حروف عربية فقط/);
assert.match(arabicNameError('أحمد Mohamed', 'ar'), /حروف عربية فقط/);
assert.match(arabicNameError('أحمد 123', 'ar'), /حروف عربية فقط/);
assert.match(arabicNameError('أحمد ٢ محمد', 'ar'), /حروف عربية فقط/);
ok('Latin letters and digits, Western or Arabic-Indic, are refused with one message');

assert.match(arabicNameError('أحمد', 'ar'), /الاسم الأول واسم العائلة/);
assert.match(arabicNameError('أحمد', 'en'), /first name and a family name/);
ok('a single word is refused as an incomplete name');

assert.match(arabicNameError('علي م', 'ar'), /قصير/);
ok('two very short parts are refused as too short');

for (const message of [
  arabicNameError('', 'ar'),
  arabicNameError('Ahmed', 'ar'),
  arabicNameError('أحمد', 'ar'),
  arabicNameError('علي م', 'ar'),
]) {
  assert.equal(LATIN.test(message), false, `Arabic message leaked Latin letters: ${message}`);
}
ok('every Arabic message is free of Latin characters');

// --- the two choices -------------------------------------------------------
assert.equal(isStudyMode('online'), true);
assert.equal(isStudyMode('offline'), true);
assert.equal(isStudyMode('hybrid'), false);
assert.equal(isStudyPrivacy('group'), true);
assert.equal(isStudyPrivacy('private'), true);
assert.equal(isStudyPrivacy('shared'), false);
ok('only the two recorded values pass the study-mode and privacy checks');

// --- the age message -------------------------------------------------------
const twoSided = ageBandMessage({
  age: 15,
  minAge: 8,
  maxAge: 10,
  course: { slug: 'tech-makers-explorers', title: 'Tech Makers – Explorers' },
  locale: 'ar',
});
assert.match(twoSided, /الطالب عمره 15 سنة/);
assert.match(twoSided, /مسار المستكشفين في تك ميكرز/);
assert.match(twoSided, /من 8 إلى 10 سنة/);
assert.match(twoSided, /ارجع لخطوة البرنامج واختاره/);
assert.match(twoSided, /صححه من نفس الخطوة/);
assert.match(twoSided, /واتساب/);
assert.equal(LATIN.test(twoSided), false, 'the Arabic age message must carry no Latin letters');
ok('the Arabic two-sided message names the age, the band and the three next steps, in Arabic only');

const twoSidedEn = ageBandMessage({
  age: 15,
  minAge: 8,
  maxAge: 10,
  course: { slug: 'tech-makers-explorers', title: 'Tech Makers – Explorers' },
  locale: 'en',
});
assert.match(twoSidedEn, /The student is 15 years old/);
assert.match(twoSidedEn, /Tech Makers – Explorers is for ages 8 to 10/);
assert.match(twoSidedEn, /go back to the programme step/);
ok('the English message says the same thing in its own syntax');

const minOnly = ageBandMessage({
  age: 6,
  minAge: 7,
  maxAge: null,
  course: { slug: 'tech-english', title: 'Tech English' },
  locale: 'ar',
});
assert.match(minOnly, /من 7 سنة فأكثر/);
assert.match(minOnly, /تك إنجلش/);
assert.equal(LATIN.test(minOnly), false);
ok('a minimum-only band reads as "from seven and above"');

const maxOnly = ageBandMessage({
  age: 19,
  minAge: null,
  maxAge: 18,
  course: { slug: 'tech-english', title: 'Tech English' },
  locale: 'en',
});
assert.match(maxOnly, /is for ages up to 18/);
ok('a maximum-only band reads as "up to eighteen"');

assert.equal(
  ageBandMessage({ age: 9, minAge: null, maxAge: null, course: { slug: 'x', title: 'X' }, locale: 'ar' }),
  '',
);
ok('a programme with no band produces no message at all');

const unknownCourse = ageBandMessage({
  age: 20,
  minAge: 8,
  maxAge: 16,
  course: { slug: 'some-new-course', title: 'Some New Course' },
  locale: 'ar',
});
assert.match(unknownCourse, /البرنامج المختار/);
assert.equal(LATIN.test(unknownCourse), false, 'an unknown programme must not leak its English title');
ok('a course with no Arabic name falls back to "the chosen programme", never to the English title');

// --- programme names -------------------------------------------------------
assert.equal(programmeLabel({ slug: 'techno-math', title: 'Techno Math' }, 'ar'), 'تكنو ماث');
assert.equal(programmeLabel({ slug: 'techno-math', title: 'Techno Math' }, 'en'), 'Techno Math');
assert.equal(programmeLabel({ slug: 'new-course', title: 'New Course' }, 'ar'), 'New Course');
ok('the Arabic page prints the Arabic programme name, the English page its English name');

for (const name of Object.values(ARABIC_PROGRAMME_NAMES)) {
  assert.equal(LATIN.test(name), false, `programme name leaked Latin letters: ${name}`);
}
ok('every Arabic programme name is Arabic only');

// D1: the English page named the programme in Arabic, because the English label
// was the database title and the database title is Arabic.
const ARABIC = /[\u0600-\u06FF]/;
for (const slug of Object.keys(ARABIC_PROGRAMME_NAMES)) {
  const english = programmeLabel({ slug, title: 'تك ميكرز' }, 'en');
  assert.equal(ARABIC.test(english), false, `English page printed an Arabic programme name: ${english}`);
  assert.match(english, /[A-Za-z]/, `English programme name has no English: ${english}`);
}
ok('the English page never prints an Arabic programme name');

const englishAge = ageBandMessage({
  age: 21,
  minAge: 8,
  maxAge: 16,
  course: { slug: 'tech-makers-explorers', title: 'تك ميكرز' },
  locale: 'en',
});
assert.equal(ARABIC.test(englishAge), false, `the English age message carries Arabic: ${englishAge}`);
assert.match(englishAge, /Tech Makers/, 'the English age message does not name the programme in English');
ok('the English age message names the programme in English');

// An unknown course on the English page still falls back to the database title
// rather than inventing a name.
assert.equal(programmeLabel({ slug: 'some-new-course', title: 'Some New Course' }, 'en'), 'Some New Course');
ok('an unknown course falls back to its own title on the English page');

console.log(`${pass} registration-field cases PASSED`);
