// The Arabic writing-tone rule, checked against the source it governs.
//
// Owner decision 2026-12-21 (UX finding D-14): colloquial Egyptian in buttons
// and calls to action, simplified formal Arabic in content and policies, and
// never both registers inside one string. docs/writing-tone.md states the rule;
// this test keeps it from drifting back.
//
// Run with: node --experimental-strip-types tests/unit/writingTone.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/** Visitor-facing surfaces only: the authenticated workspaces have their own pass. */
const FILES = [
  'src/app/publicPages.tsx',
  'src/pages/HomePage.tsx',
  'src/pages/AboutPage.tsx',
  'src/features/contact-request/ContactRequestPage.tsx',
  'src/features/placement-test/PlacementTestPage.tsx',
  'src/features/placement-test/PlacementCertificatePage.tsx',
  'src/features/certificates/CertificateLookupPage.tsx',
  'src/features/auth/LoginPage.tsx',
  'src/features/gallery/GalleryPage.tsx',
  'src/features/programs/TechnoMathContent.tsx',
];

/** Formal connectives that do not belong in a button label. */
const FORMAL_IN_BUTTON = ['يمكنك', 'يجب', 'ينبغي', 'تعذّر', 'تعذر', 'حاليًا', 'يُرجى', 'يرجى', 'لم يتم'];

/** Colloquial markers that do not belong in a content string. */
const COLLOQUIAL = ['مش ', 'مفيش', 'دلوقتي', 'بيتم', 'بتستخدم', 'تقدر', 'هتتواصل', 'بنعرض', 'مقدرناش', 'عشان', 'كده', 'حاجتين'];

/**
 * Strings that legitimately carry a colloquial marker although they are content,
 * each with the reason. Adding a line here is a decision, not a convenience.
 */
const EXEMPT: Array<{ text: string; why: string }> = [
  { text: 'الخطوات دي بتبدأ لما التسجيل يفتح.', why: "owner's own wording for D-11; his sentence, not ours to restyle" },
  { text: 'عندك سؤال؟ كلّمنا.', why: 'heading of the contact call-to-action block, so it follows the CTA register' },
  { text: 'عايز الأكاديمية تكلمك الأول؟', why: 'heading of the call-request call-to-action block' },
  { text: 'مش قادر تكمل الاستمارة؟ كلّمنا على واتساب', why: 'a button label, not a paragraph' },
];

const arabic = /[\u0600-\u06FF]/;
const literal = /'([^'\n]*[\u0600-\u06FF][^'\n]*)'/g;

const results: string[] = [];
function test(name: string, fn: () => void) {
  fn();
  results.push(`PASS ${name}`);
}

function source(path: string): string {
  return readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
}

function isExempt(text: string): boolean {
  return EXEMPT.some((entry) => text.includes(entry.text) || entry.text.includes(text));
}

test('no button label is written in formal Arabic', () => {
  const offenders: string[] = [];
  for (const path of FILES) {
    const lines = source(path).split('\n');
    lines.forEach((line, index) => {
      if (!/className="button|<button\b|className="inline-link/.test(line)) return;
      const label = lines.slice(index, index + 4).join('\n');
      for (const match of label.matchAll(literal)) {
        const text = match[1];
        if (isExempt(text)) continue;
        if (FORMAL_IN_BUTTON.some((word) => text.includes(word))) offenders.push(`${path}:${index + 1} ${text}`);
      }
    });
  }
  assert.deepEqual(offenders, []);
});

test('no single string mixes the two registers', () => {
  const offenders: string[] = [];
  for (const path of FILES) {
    for (const match of source(path).matchAll(literal)) {
      const text = match[1];
      if (!arabic.test(text) || isExempt(text)) continue;
      const formal = FORMAL_IN_BUTTON.some((word) => text.includes(word));
      const colloquial = COLLOQUIAL.some((word) => text.includes(word));
      if (formal && colloquial) offenders.push(`${path} ${text}`);
    }
  }
  assert.deepEqual(offenders, []);
});

test('every exemption carries a reason', () => {
  for (const entry of EXEMPT) assert.ok(entry.why.length > 20, entry.text);
});

for (const line of results) console.log(line);
console.log(`${results.length} checks passed`);
