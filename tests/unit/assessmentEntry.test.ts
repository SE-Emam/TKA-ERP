// D-T1 regression: the assessment card must not produce a score or a threshold
// verdict before the trainer has entered every component.
//
// Run with: node --experimental-strip-types tests/unit/assessmentEntry.test.ts
import assert from 'node:assert/strict';
import {
  CERTIFICATE_THRESHOLD,
  renderThresholdCopy,
  EMPTY_ASSESSMENT_DRAFT,
  componentScoresFromDraft,
  readComponentScore,
  summarizeAssessmentDraft,
} from '../../src/features/trainer/assessmentEntry.ts';

const results: string[] = [];
function test(name: string, fn: () => void) {
  fn();
  results.push(`PASS ${name}`);
}

test('an untouched draft has no total and no verdict', () => {
  const summary = summarizeAssessmentDraft(EMPTY_ASSESSMENT_DRAFT);
  assert.equal(summary.complete, false);
  assert.equal(summary.total, null);
  assert.equal(summary.qualifiesForCertificate, null);
});

test('one or two components is still not a score', () => {
  assert.equal(summarizeAssessmentDraft({ attendance: '18', practical: '', exam: '' }).total, null);
  assert.equal(summarizeAssessmentDraft({ attendance: '18', practical: '36', exam: '' }).total, null);
  assert.equal(
    summarizeAssessmentDraft({ attendance: '18', practical: '36', exam: '' }).qualifiesForCertificate,
    null,
  );
});

test('a complete draft totals its components and judges the threshold', () => {
  const passing = summarizeAssessmentDraft({ attendance: '18', practical: '36', exam: '32' });
  assert.deepEqual(passing, { complete: true, total: 86, qualifiesForCertificate: true });

  const below = summarizeAssessmentDraft({ attendance: '20', practical: '30', exam: '24' });
  assert.deepEqual(below, { complete: true, total: 74, qualifiesForCertificate: false });

  const exactly = summarizeAssessmentDraft({
    attendance: '20',
    practical: '30',
    exam: String(CERTIFICATE_THRESHOLD - 50),
  });
  assert.equal(exactly.total, CERTIFICATE_THRESHOLD);
  assert.equal(exactly.qualifiesForCertificate, true);
});

test('a zero is a score, an empty field is not', () => {
  assert.equal(summarizeAssessmentDraft({ attendance: '0', practical: '0', exam: '0' }).total, 0);
  assert.equal(
    summarizeAssessmentDraft({ attendance: '0', practical: '0', exam: '0' }).qualifiesForCertificate,
    false,
  );
  assert.equal(summarizeAssessmentDraft({ attendance: '0', practical: '0', exam: '' }).total, null);
});

test('each component is held inside its own maximum', () => {
  assert.equal(readComponentScore('99', 20), '20');
  assert.equal(readComponentScore('41', 40), '40');
  assert.equal(readComponentScore('7', 20), '7');
});

test('a stray character clears the field instead of reading as zero', () => {
  assert.equal(readComponentScore('', 20), '');
  assert.equal(readComponentScore('abc', 20), '');
  assert.equal(readComponentScore('-', 20), '');
});

test('the saved payload carries numbers, not the raw strings', () => {
  assert.deepEqual(componentScoresFromDraft({ attendance: '18', practical: '36', exam: '32' }), {
    attendance: 18,
    practical: 36,
    exam: 32,
  });
});

test('the threshold sentence follows the constant while the dictionary key stays intact', () => {
  const key = 'مستوفٍ لمعايير الشهادة الأكاديمية (الدرجة ≥ 75%)';
  // At the current threshold the sentence is unchanged, so the dictionary key
  // and the rendered copy are the same string and the translation still hits.
  assert.equal(renderThresholdCopy(key), key);
  // A different threshold changes only the number, never the sentence around it.
  assert.equal(
    renderThresholdCopy(key, 80),
    'مستوفٍ لمعايير الشهادة الأكاديمية (الدرجة ≥ 80%)',
  );
  assert.equal(renderThresholdCopy('الدرجة ≥ 75% تؤهل الطالب للشهادة.', 90), 'الدرجة ≥ 90% تؤهل الطالب للشهادة.');
});

test('a sentence without the threshold literal is left alone', () => {
  const plain = 'هذه الدرجة تؤهل الطالب للحصول على الشهادة المعتمدة.';
  assert.equal(renderThresholdCopy(plain, 80), plain);
});

console.log(results.join('\n'));
console.log(`\n${results.length} passed`);
