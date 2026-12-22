// The root redirect table (2026-12-22).
//
// tka-egypt.com/ used to answer the application shell, so a link to the root
// previewed "TKA Egypt" and nothing else. It is now a permanent host redirect:
// an English Accept-Language goes to /en, everything else to /ar - the same
// fallback detectLocale() uses on the client.
//
// What this test can prove: the table, and the anchoring of the condition. What
// it cannot prove: that the host executes it. Vercel's header matching is not
// run here, so nothing below is a live request.
//
// Run with: node --experimental-strip-types tests/unit/rootRedirect.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const results: string[] = [];
function test(name: string, fn: () => void) {
  fn();
  results.push(`PASS ${name}`);
}

interface Rule {
  source: string;
  destination: string;
  permanent?: boolean;
  statusCode?: number;
  has?: Array<{ type: string; key: string; value: string }>;
}

const config = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
  redirects?: Rule[];
  rewrites?: Array<{ source: string; destination: string }>;
};

const rootRules = (config.redirects ?? []).filter((rule) => rule.source === '/');
const englishRule = rootRules.find((rule) => rule.destination === '/en');
const arabicRule = rootRules.find((rule) => rule.destination === '/ar');

/** The same evaluation the host documents: the rule applies when the header
 *  value matches the condition's regular expression. */
function matches(rule: Rule, acceptLanguage: string | null): boolean {
  const conditions = rule.has ?? [];
  if (conditions.length === 0) return true;
  return conditions.every((condition) => {
    if (condition.type !== 'header' || condition.key.toLowerCase() !== 'accept-language') return false;
    if (acceptLanguage === null) return false;
    return new RegExp(condition.value).test(acceptLanguage);
  });
}

/** Which rule the host would take for one Accept-Language value: first match. */
function decide(acceptLanguage: string | null): string {
  const rule = rootRules.find((candidate) => matches(candidate, acceptLanguage));
  return rule?.destination ?? 'none';
}

test('the root is a redirect to both locale homes, and a permanent one', () => {
  assert.equal(rootRules.length, 2, `expected two rules for /, found ${rootRules.length}`);
  assert.equal(englishRule !== undefined, true);
  assert.equal(arabicRule !== undefined, true);
  for (const rule of rootRules) {
    assert.equal(rule.permanent, true, `${rule.destination} is not permanent (308)`);
    assert.equal(rule.statusCode, undefined, 'a statusCode would override permanent');
  }
});

test('the root is no longer rewritten to the shell', () => {
  const sources = (config.rewrites ?? []).map((rule) => rule.source);
  assert.equal(sources.includes('/'), false, 'vercel.json still rewrites / to the shell');
});

test('English reaches /en', () => {
  for (const value of ['en', 'en-US,en;q=0.9', 'en-GB', 'EN-us']) {
    assert.equal(decide(value), '/en', `Accept-Language ${value} did not reach /en`);
  }
});

test('Arabic and everything else reaches /ar', () => {
  for (const value of ['ar', 'ar-EG,ar;q=0.9', 'fr-FR,fr;q=0.9,en;q=0.8', 'de', '']) {
    assert.equal(decide(value), '/ar', `Accept-Language ${value} did not reach /ar`);
  }
});

test('English later in the list does not win: the condition is anchored', () => {
  // The negative control for the anchoring rule. An unanchored "en" matches
  // anywhere in the value, which is exactly the bug this guards against.
  const unanchored = /en/;
  assert.equal(unanchored.test('ar,en;q=0.5'), true, 'the control must be able to reproduce the bug');
  assert.equal(decide('ar,en;q=0.5'), '/ar', 'a visitor who prefers Arabic was sent to /en');
  const condition = englishRule?.has?.[0]?.value ?? '';
  assert.equal(condition.startsWith('^'), true, `the English condition is not anchored: ${condition}`);
});

test('no rule sends /en or /ar back to the root', () => {
  for (const rule of config.redirects ?? []) {
    assert.equal(['/en', '/ar'].includes(rule.source), false, `a redirect on ${rule.source} would loop`);
  }
});

test('a request with no Accept-Language still lands on a page', () => {
  assert.equal(decide(null), '/ar');
});

console.log(results.join('\n'));
console.log(`\n${results.length} passed`);
