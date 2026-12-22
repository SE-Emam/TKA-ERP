// Unit tests for the document metadata the runtime and the build share.
// Owner decision 2026-12-21 (ق١٤): one module, two readers, so the head a
// crawler is served and the head the application writes cannot drift.
// Run with: node --experimental-strip-types tests/unit/routeMeta.test.ts
import assert from 'node:assert/strict';
import { routeMetadata, SITE_NAME } from '../../src/lib/routeMeta.ts';

const SITE = 'https://tka-egypt.com';
const results: string[] = [];
function test(name: string, fn: () => void) {
  fn();
  results.push(`PASS ${name}`);
}

test('a public page carries its own title, canonical and alternates', () => {
  const meta = routeMetadata({ path: '/about', locale: 'ar', siteUrl: SITE });
  assert.equal(meta.title, 'من نحن | TKA Egypt');
  assert.equal(meta.canonical, `${SITE}/ar/about`);
  assert.deepEqual(
    meta.alternates.map((alternate) => alternate.hreflang),
    ['en', 'ar', 'x-default'],
  );
  assert.equal(meta.alternates[0].href, `${SITE}/en/about`);
  assert.equal(meta.alternates[2].href, `${SITE}/en/about`);
  assert.equal(meta.ogLocale, 'ar_EG');
});

test('the locale root has no trailing slash in its canonical address', () => {
  assert.equal(routeMetadata({ path: '/', locale: 'en', siteUrl: SITE }).canonical, `${SITE}/en`);
  assert.equal(routeMetadata({ path: '', locale: 'ar', siteUrl: SITE }).canonical, `${SITE}/ar`);
});

test('the locale home carries a title, a description and social tags of its own', () => {
  // The two homes are written their own files (owner request 2026-12-21, item
  // 4). The shell they used to be served from names the site in English, so a
  // home preview in either language said the same thing and carried no address
  // of its own. These are the strings the build writes into those files.
  const en = routeMetadata({ path: '/', locale: 'en', siteUrl: SITE });
  const ar = routeMetadata({ path: '/', locale: 'ar', siteUrl: SITE });
  for (const meta of [en, ar]) {
    assert.notEqual(meta.title, SITE_NAME, 'the home falls back to the bare site name');
    assert.notEqual(meta.description, '', 'the home has no description of its own');
    assert.equal(meta.ogType, 'website');
    assert.equal(meta.ogSiteName, SITE_NAME);
    assert.equal(meta.ogImage, `${SITE}/og-image.png`);
  }
  assert.notEqual(en.title, ar.title, 'both languages carry the same home title');
  assert.equal(en.ogLocale, 'en_US');
  assert.equal(ar.ogLocale, 'ar_EG');
  assert.equal(en.alternates[0].href, `${SITE}/en`);
  assert.equal(en.alternates[1].href, `${SITE}/ar`);
  assert.equal(ar.alternates[2].href, `${SITE}/en`);
});

test('the not-found screen has no canonical address', () => {
  // The address does not exist. A canonical link would name it as the home of a
  // document, which is exactly what the screen is denying.
  const meta = routeMetadata({ path: '/not-a-page', locale: 'en', siteUrl: SITE, notFound: true });
  assert.equal(meta.canonical, '');
});

test('a path with no strings of its own falls back to the site name', () => {
  const meta = routeMetadata({ path: '/not-in-the-map', locale: 'en', siteUrl: SITE });
  assert.equal(meta.title, SITE_NAME);
  assert.equal(meta.description, '');
  // The canonical address is still the address the visitor is on, which is what
  // a crawler needs to tell two pages apart; it is the not-found screen that
  // has none.
  assert.equal(meta.canonical, `${SITE}/en/not-in-the-map`);
});

test('a programme page has a title of its own in both languages', () => {
  for (const path of ['/tech-makers', '/techno-math', '/tech-english']) {
    for (const locale of ['en', 'ar'] as const) {
      const meta = routeMetadata({ path, locale, siteUrl: SITE });
      assert.notEqual(meta.title, SITE_NAME, `${path} has no title in ${locale}`);
      assert.notEqual(meta.description, '', `${path} has no description in ${locale}`);
    }
  }
});

console.log(results.join('\n'));
console.log(`\n${results.length} unit cases PASSED`);
