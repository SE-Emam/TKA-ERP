// The placement form's rules, and the promise that its messages reach the screen
// as written.
//
// Why this exists: the UX report (finding 1) found that the English form answered
// every input mistake with one generic line while the Arabic form named the field.
// The messages were correct all along; the shared error panel replaced the English
// ones with a fallback, and passed the Arabic ones through only because they
// contained Arabic. These tests fail if that ever comes back.
//
// Run with: node --experimental-strip-types tests/unit/placementForm.test.ts
import assert from 'node:assert/strict';
import { humanMessage, isHumanMessage } from '../../src/lib/humanMessage.ts';
import {
  MAX_AGE,
  MIN_AGE,
  checkPlacementForm,
  checkPlacementFormAll,
  type PlacementFormValues,
} from '../../src/features/placement-test/placementForm.ts';

const GENERIC_AR = 'تعذر إكمال العملية، يرجى المحاولة لاحقاً.';
const GENERIC_EN = 'Unable to complete the operation. Please try again later.';

const good: PlacementFormValues = {
  name: 'أحمد محمد علي',
  phone: '+20 100 000 0000',
  email: 'guardian@example.com',
  age: '10',
};

let checks = 0;
function check(name: string, run: () => void) {
  run();
  checks += 1;
  console.log(`ok ${checks} - ${name}`);
}

const cases: Array<{ label: string; values: PlacementFormValues; consent: boolean; field: string }> = [
  { label: 'name not triple', values: { ...good, name: 'أحمد' }, consent: true, field: 'name' },
  { label: 'name with one-letter part', values: { ...good, name: 'أحمد م علي' }, consent: true, field: 'name' },
  { label: 'phone too short', values: { ...good, phone: '12345' }, consent: true, field: 'phone' },
  { label: 'phone too long', values: { ...good, phone: '+20 100 000 0000 0000' }, consent: true, field: 'phone' },
  { label: 'email missing at', values: { ...good, email: 'guardian.example.com' }, consent: true, field: 'email' },
  { label: 'email missing domain end', values: { ...good, email: 'guardian@example' }, consent: true, field: 'email' },
  { label: 'age empty', values: { ...good, age: '' }, consent: true, field: 'age' },
  { label: 'age below the band', values: { ...good, age: String(MIN_AGE - 1) }, consent: true, field: 'age' },
  { label: 'age above the band', values: { ...good, age: String(MAX_AGE + 1) }, consent: true, field: 'age' },
  { label: 'consent missing', values: good, consent: false, field: 'consent' },
];

// The one rule that matters most: every message the form can produce is offered
// to the marker, so the shared error panel hands it to the visitor untouched, in
// the language the interface is open in.
for (const locale of ['ar', 'en'] as const) {
  for (const item of cases) {
    check(`${item.label} (${locale}) names its field and is marked final`, () => {
      const marked: string[] = [];
      const problem = checkPlacementForm(item.values, item.consent, locale, (message) => {
        marked.push(message);
        return humanMessage(message);
      });
      assert.ok(problem, `${item.label}: expected a problem`);
      assert.equal(problem.field, item.field, `${item.label}: wrong field`);
      assert.ok(problem.message.length > 8, `${item.label}: message is empty`);
      assert.equal(marked.includes(problem.message), true, `${item.label} (${locale}): not marked final`);
      assert.equal(isHumanMessage(problem.message), true, `${item.label} (${locale}): marker did not stick`);
      assert.notEqual(problem.message, locale === 'ar' ? GENERIC_AR : GENERIC_EN, `${item.label}: generic fallback`);
    });
  }
}

// A visitor who leaves everything blank gets every message at once, in the
// order the fields appear, instead of one message and four more submits.
check('an empty form reports every field in one pass, in field order', () => {
  const problems = checkPlacementFormAll(
    { name: '', phone: '', email: '', age: '' },
    false,
    'ar',
    humanMessage,
  );
  assert.deepEqual(
    problems.map((problem) => problem.field),
    ['name', 'phone', 'email', 'age', 'consent'],
  );
  for (const problem of problems) {
    assert.match(problem.message, /[\u0600-\u06FF]/, `${problem.field}: message is not Arabic`);
    assert.equal(isHumanMessage(problem.message), true, `${problem.field}: marker did not stick`);
  }
});

check('a complete form reports nothing', () => {
  assert.deepEqual(checkPlacementFormAll(good, true, 'ar', humanMessage), []);
  assert.deepEqual(checkPlacementFormAll(good, true, 'en', humanMessage), []);
});

check('the single-problem helper is the first of the full list', () => {
  const values: PlacementFormValues = { ...good, name: 'أحمد', email: 'nope' };
  assert.equal(checkPlacementForm(values, true, 'en')?.field, checkPlacementFormAll(values, true, 'en')[0].field);
  assert.equal(checkPlacementFormAll(values, true, 'en').length, 2);
});

check('English messages are English and Arabic messages are Arabic, never mixed', () => {
  for (const item of cases) {
    const ar = checkPlacementForm(item.values, item.consent, 'ar', humanMessage);
    const en = checkPlacementForm(item.values, item.consent, 'en', humanMessage);
    assert.ok(ar && en);
    assert.match(ar.message, /[\u0600-\u06FF]/, `${item.label}: Arabic message has no Arabic`);
    assert.doesNotMatch(ar.message, /[A-Za-z]{2,}/, `${item.label}: Arabic message carries Latin words`);
    assert.match(en.message, /[A-Za-z]{2,}/, `${item.label}: English message has no English`);
    assert.doesNotMatch(en.message, /[\u0600-\u06FF]/, `${item.label}: English message carries Arabic`);
  }
});

check('a complete form with consent passes', () => {
  assert.equal(checkPlacementForm(good, true, 'ar', humanMessage), null);
  assert.equal(checkPlacementForm(good, true, 'en', humanMessage), null);
});

check('the age message names the real band, not a written-in number', () => {
  const problem = checkPlacementForm({ ...good, age: '' }, true, 'en', humanMessage);
  assert.ok(problem);
  assert.match(problem.message, new RegExp(`${MIN_AGE}`));
  assert.match(problem.message, new RegExp(`${MAX_AGE}`));
});

check('the rules still refuse what they refused before the move', () => {
  // Same boundaries the page used before this module existed.
  assert.equal(checkPlacementForm({ ...good, phone: '12345678' }, true, 'en'), null);
  assert.equal(checkPlacementForm({ ...good, phone: '1234567' }, true, 'en')?.field, 'phone');
  assert.equal(checkPlacementForm({ ...good, name: 'أحمد محمد' }, true, 'en')?.field, 'name');
  assert.equal(checkPlacementForm({ ...good, age: String(MIN_AGE) }, true, 'en'), null);
  assert.equal(checkPlacementForm({ ...good, age: String(MAX_AGE) }, true, 'en'), null);
  assert.equal(checkPlacementForm({ ...good, age: '7.5' }, true, 'en')?.field, 'age');
});

check('without a marker the message is returned unchanged, so the module stays pure', () => {
  const problem = checkPlacementForm({ ...good, email: 'nope' }, true, 'en');
  assert.ok(problem);
  assert.equal(problem.message, 'That email address does not look right.');
});

// Marking is opt-in on purpose: a technical payload must stay unmarked so the
// panel still translates it instead of showing it raw.
check('technical payloads are not marked, so the panel still translates them', () => {
  assert.equal(isHumanMessage('duplicate key value violates unique constraint "x"'), false);
  assert.equal(isHumanMessage('failed to fetch'), false);
});

check('marking is what the registry says it is', () => {
  const message = 'Anything already written for a person.';
  assert.equal(isHumanMessage(message), false);
  assert.equal(humanMessage(message), message);
  assert.equal(isHumanMessage(message), true);
});

console.log(`\n${checks} checks passed.`);
