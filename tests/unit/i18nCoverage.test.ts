// Unit tests for English coverage of the i18n dictionary.
//
// Every user-visible Arabic string in the app is passed through t(), and t()
// falls back to the Arabic key when dictionary.en.ts has no entry. That
// fallback is silent: an English page simply renders Arabic, which is how the
// trainer workspace shipped with 114 untranslated strings (QA defect D-T2).
//
// This test fails when a new Arabic key reaches t() with no English entry, and
// when the dictionary defines the same key twice (a duplicate is legal in an
// object literal and the last value silently wins).
//
// Run with: node --experimental-strip-types tests/unit/i18nCoverage.test.ts
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const results: string[] = [];
function test(name: string, fn: () => void) {
  fn();
  results.push(`PASS ${name}`);
}

const DICTIONARY = 'src/i18n/dictionary.en.ts';
const SOURCE_ROOT = 'src';

/**
 * Files whose Arabic strings are known to have no English entry today.
 *
 * Empty since 21 December 2026: the finance dues manager was the last entry,
 * sixteen strings, and it is now translated, so it passes the same rule as
 * every other file. An entry added here keeps a known gap visible and counted
 * instead of letting it hide the rule: any file not listed fails this test.
 */
const UNTRANSLATED_BY_DECISION = new Map<string, number>();

const ARABIC = /[\u0600-\u06FF]/;

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      out.push(...walk(path));
      continue;
    }
    if (path.endsWith('.tsx') || path.endsWith('.ts')) out.push(path);
  }
  return out;
}

const dictionarySource = readFileSync(DICTIONARY, 'utf8');

/** Keys the dictionary defines, in source order. */
function dictionaryKeys(): string[] {
  const keys: string[] = [];
  const pattern = /^\s*"((?:[^"\\]|\\.)+)"\s*:/gm;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(dictionarySource)) !== null) keys.push(match[1]);
  return keys;
}

/** Arabic keys passed to t() anywhere in src, with the file that uses them. */
function translatedCalls(): Map<string, Set<string>> {
  const found = new Map<string, Set<string>>();
  for (const file of walk(SOURCE_ROOT)) {
    const source = readFileSync(file, 'utf8');
    const pattern = /(?<![A-Za-z])t\(\s*'((?:[^'\\]|\\.)+)'/g;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(source)) !== null) {
      const key = match[1];
      if (!ARABIC.test(key)) continue;
      if (!found.has(key)) found.set(key, new Set());
      found.get(key)!.add(file);
    }
  }
  return found;
}

const keys = dictionaryKeys();
const english = new Set(keys);
const calls = translatedCalls();

test('the dictionary defines no duplicate key', () => {
  const seen = new Map<string, number>();
  for (const key of keys) seen.set(key, (seen.get(key) ?? 0) + 1);
  const duplicates = [...seen.entries()].filter(([, count]) => count > 1).map(([key]) => key);
  assert.deepEqual(duplicates, [], `duplicate dictionary keys: ${duplicates.join(' | ')}`);
});

test('every Arabic key passed to t() has an English entry', () => {
  const untranslated: string[] = [];
  for (const [key, files] of calls) {
    if (english.has(key)) continue;
    const onlyAllowed = [...files].every((file) => UNTRANSLATED_BY_DECISION.has(file));
    if (onlyAllowed) continue;
    untranslated.push(`${key} (${[...files].join(', ')})`);
  }
  assert.deepEqual(
    untranslated,
    [],
    `Arabic keys with no English entry: ${untranslated.join(' | ')}`,
  );
});

test('the trainer workspace is fully translated', () => {
  const trainerFiles = [
    'src/features/workspaces/RoleWorkspace.tsx',
    'src/features/trainer/TrainerAttendanceManager.tsx',
    'src/features/trainer/TrainerAssessmentManager.tsx',
    'src/features/trainer/TrainerLessonsManager.tsx',
  ];
  const untranslated: string[] = [];
  for (const [key, files] of calls) {
    if (english.has(key)) continue;
    if ([...files].some((file) => trainerFiles.includes(file))) untranslated.push(key);
  }
  assert.deepEqual(untranslated, [], `trainer keys with no English entry: ${untranslated.join(' | ')}`);
});

test('the known exceptions are counted, not hidden', () => {
  for (const [file, expected] of UNTRANSLATED_BY_DECISION) {
    const found = [...calls.entries()]
      .filter(([key, files]) => !english.has(key) && files.has(file) && [...files].every((f) => UNTRANSLATED_BY_DECISION.has(f)))
      .length;
    assert.equal(found, expected, `expected ${expected} known untranslated keys in ${file}, found ${found}`);
  }
});

test('no English value is left in Arabic', () => {
  const stillArabic: string[] = [];
  const pattern = /^\s*"((?:[^"\\]|\\.)+)"\s*:\s*"((?:[^"\\]|\\.)+)",?$/gm;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(dictionarySource)) !== null) {
    const [, key, value] = match;
    if (ARABIC.test(value) && !ARABIC.test(key)) stillArabic.push(key);
  }
  assert.deepEqual(stillArabic, [], `English values still in Arabic: ${stillArabic.join(' | ')}`);
});


test('no Arabic literal in the workspace files lacks an English sibling', () => {
  const files = [
    'src/features/workspaces/RoleWorkspace.tsx',
    'src/features/trainer/TrainerAttendanceManager.tsx',
    'src/features/trainer/TrainerAssessmentManager.tsx',
    'src/features/trainer/TrainerLessonsManager.tsx',
  ];
  const offenders: string[] = [];
  for (const file of files) {
    const lines = readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, index) => {
      for (const match of line.matchAll(/'([^'\n]*[\u0600-\u06FF][^'\n]*)'/g)) {
        const literal = match[1];
        if (english.has(literal)) continue;
        // An Arabic literal is acceptable only beside an English branch of the
        // same ternary, which is how these files localise inline. Look at a
        // small window because a long sentence often wraps onto its own line.
        const window = lines.slice(Math.max(0, index - 4), index + 5).join('\n').replace(`'${literal}'`, '');
        if (!/['"][^'"]*[A-Za-z]{3,}[^'"]*['"]/.test(window)) {
          offenders.push(`${file}: ${literal}`);
        }
      }
    });
  }
  assert.deepEqual(offenders, [], `Arabic literals with no English sibling: ${offenders.join(' | ')}`);
});

console.log(results.join('\n'));

// --- The currency labels in the finance dues manager (2026-12-22) -----------
// The three option labels used to be bare JSX text, so /en rendered Arabic.
// They go through t() now, which puts them under the rule above; the negative
// control below proves this file would catch a revert.
const CURRENCY_LABELS = ['EGP — جنيه مصري', 'SAR — ريال سعودي', 'AED — درهم إماراتي'];
const FINANCE = 'src/features/finance/FinanceDuesManager.tsx';

/** Labels rendered as bare JSX text, i.e. not wrapped in t(). */
function bareCurrencyLabels(source: string): string[] {
  return CURRENCY_LABELS.filter((label) => source.includes(`<option value="${label.slice(0, 3)}">${label}</option>`));
}

test('the currency labels go through the dictionary', () => {
  const source = readFileSync(FINANCE, 'utf8');
  assert.deepEqual(bareCurrencyLabels(source), [], 'a currency label is still a bare literal');
  for (const label of CURRENCY_LABELS) {
    assert.equal(calls.has(label), true, `${label} is not passed through t()`);
    assert.equal(english.has(label), true, `${label} has no English entry`);
  }
});

test('reverting a currency label to a literal fails this test and names it', () => {
  const source = readFileSync(FINANCE, 'utf8');
  const reverted = CURRENCY_LABELS.reduce(
    (text, label) => text.replace(`{t('${label}')}`, label),
    source,
  );
  assert.notEqual(reverted, source, 'the control could not build a reverted source');
  assert.deepEqual(bareCurrencyLabels(reverted), CURRENCY_LABELS, 'the check did not name every reverted label');
});

console.log(`\n${results.length} unit cases PASSED`);
