// The header's admissions link (2026-12-22).
//
// The owner renamed the header entry: «القبول» is now «التسجيل», and the English
// "Admissions" is now "Registration". Only the header label moved. The address
// (/admissions), the page, its heading and its document title are unchanged, so
// a visitor who follows the link lands exactly where they did before - the
// header now calls the page by the name the owner uses for it.
//
// What this test proves: the two labels, that the header link still points at
// /admissions, that /admissions is still a served page, and that the page's own
// title did not move with the label. It does not render the header: it reads the
// label table and the source line that uses it, the way the dictionary and route
// tests read theirs.
//
// Run with: node --experimental-strip-types tests/unit/headerNavLabels.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ui } from '../../src/i18n/ui.ts';
import { SERVED_ROUTE_SHAPES } from '../../src/app/publicRoutePaths.ts';
import { routeMetadata } from '../../src/lib/routeMeta.ts';

const results: string[] = [];
function test(name: string, fn: () => void) {
  fn();
  results.push(`PASS ${name}`);
}

const SITE = 'https://tka-egypt.com';
const appSource = readFileSync('src/app/App.tsx', 'utf8');

test('the header calls the admissions entry «التسجيل» and "Registration"', () => {
  assert.deepEqual(ui.admissions, { ar: 'التسجيل', en: 'Registration' });
});

test('the old wording is gone from the header label', () => {
  assert.equal(ui.admissions.ar.includes('القبول'), false, `the header still says ${ui.admissions.ar}`);
  assert.equal(ui.admissions.en.includes('Admissions'), false, `the header still says ${ui.admissions.en}`);
});

test('the header link still points at /admissions', () => {
  // The nav entry is the one place ui.admissions is rendered. If the label moves
  // and the address moves with it, the rename quietly becomes a new page.
  const navLink = /to=\{href\('([^']+)'\)\}[^>]*>\{tr\(ui\.admissions\)\}/.exec(appSource);
  assert.ok(navLink, 'the header no longer renders ui.admissions as a nav link');
  assert.equal(navLink[1], '/admissions', `the header link now points at ${navLink[1]}`);
  const uses = appSource.match(/ui\.admissions/g) ?? [];
  assert.equal(uses.length, 1, `ui.admissions is rendered ${uses.length} times, so a label moved outside the header`);
});

test('/admissions is still a served page', () => {
  const shape = SERVED_ROUTE_SHAPES.find((entry) => entry.path === '/admissions');
  assert.ok(shape, '/admissions is no longer a served route');
  assert.equal(shape.localized, true, '/admissions is no longer served in both languages');
  assert.equal(shape.redirect, undefined, '/admissions became a redirect instead of a page');
});

test('the page title follows the header rename', () => {
  assert.equal(routeMetadata({ path: '/admissions', locale: 'en', siteUrl: SITE }).title, 'Registration | TKA Egypt');
  assert.equal(routeMetadata({ path: '/admissions', locale: 'ar', siteUrl: SITE }).title, 'التسجيل | TKA Egypt');
});

test('the neighbouring header labels did not move', () => {
  assert.deepEqual(ui.home, { ar: 'الرئيسية', en: 'Home' });
  assert.deepEqual(ui.about, { ar: 'من نحن', en: 'About us' });
  assert.deepEqual(ui.programs, { ar: 'البرامج', en: 'Programs' });
  assert.deepEqual(ui.certificate, { ar: 'الشهادة', en: 'Certificate' });
});

console.log(results.join('\n'));
console.log(`\n${results.length} passed`);
