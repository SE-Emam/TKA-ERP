// Unit tests for the host routing table (defect D-01, 2026-12-21).
//
// Every address the application serves has to be listed in vercel.json, and the
// list must not carry a catch-all: with a catch-all, an unknown address answers
// 200 with the application shell, which is the soft 404 this defect is about.
//
// This compares the configuration with the application's own address list
// (src/app/publicRoutePaths.ts). It does not check an HTTP status — that needs
// the host — so it is the guard against the list drifting, not proof of the
// status. scripts/check-route-status.mjs checks the status the routing table
// produces, and a deployed site is checked with curl.
//
// Run with: node --experimental-strip-types tests/unit/vercelRoutes.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  expectedRedirects,
  expectedRootRedirects,
  expectedRewrites,
  LOCALE_PREFIXES,
  SERVED_ROUTE_SHAPES,
} from '../../src/app/publicRoutePaths.ts';

const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
  rewrites?: { source: string; destination: string }[];
};
const actual = (vercel.rewrites ?? []).map((rule) => `${rule.source} -> ${rule.destination}`);

// The redirects block, read the same way: some checks below ask whether an address
// is served by a rewrite or redirected, and that question needs both.
const vercelRedirects =
  (vercel as { redirects?: { source: string; destination: string; permanent?: boolean; statusCode?: number }[] })
    .redirects ?? [];
const expected = expectedRewrites().map((rule) => `${rule.source} -> ${rule.destination}`);

/**
 * The public pages the build writes its own HTML file for, one per language
 * (owner decision 2026-12-21, ق١٤), and the two locale homes (owner request
 * 2026-12-21, item 4). Listed literally rather than read from the table, for the
 * same reason REQUIRED_ADDRESSES is: a page dropped from the table has to fail a
 * check that does not consult the table.
 */
const PRERENDERED_ADDRESSES = [
  '/en',
  '/ar',
  '/en/about',
  '/ar/about',
  '/en/programs',
  '/ar/programs',
  '/en/tech-makers',
  '/ar/tech-makers',
  '/en/techno-math',
  '/ar/techno-math',
  '/en/tech-english',
  '/ar/tech-english',
  '/en/admissions',
  '/ar/admissions',
  '/en/contact-request',
  '/ar/contact-request',
  '/en/gallery',
  '/ar/gallery',
  '/en/privacy',
  '/ar/privacy',
  '/en/certificate',
  '/ar/certificate',
  '/en/placement-test',
  '/ar/placement-test',
];
const prerendered = new Set(PRERENDERED_ADDRESSES);
const PRERENDERED_FILES = new Set(PRERENDERED_ADDRESSES.map((address) => `${address}/index.html`));

/** What vercel.json serves an address from, or undefined when it serves nothing. */
function destinationOf(source: string): string | undefined {
  const rule = actual.find((entry) => entry.startsWith(`${source} ->`));
  return rule?.split(' -> ')[1];
}

/**
 * The destination an address must have. A prerendered page comes from its own
 * file; every other address comes from the shell. The checks below are about
 * which addresses exist, so they ask this rather than hard-coding the shell.
 */
function expectedDestination(source: string): string {
  const bare = source.replace(/\/$/, '');
  return prerendered.has(bare) ? `${bare}/index.html` : '/index.html';
}

function assertServed(source: string): void {
  const destination = destinationOf(source);
  assert.ok(destination, `vercel.json does not serve ${source}`);
  assert.equal(destination, expectedDestination(source), `${source} is served ${destination}`);
}

assert.deepEqual(
  actual,
  expected,
  'vercel.json rewrites differ from the addresses the site serves (src/app/publicRoutePaths.ts)',
);

// A catch-all would swallow the 404 page again.
for (const rule of actual) {
  assert.ok(
    !rule.startsWith('/(.*) ->') && !rule.startsWith('/* ->'),
    `vercel.json still has a catch-all rewrite: ${rule}`,
  );
}

// Both languages for every localised address.
for (const shape of SERVED_ROUTE_SHAPES) {
  if (!shape.localized) continue;
  for (const locale of LOCALE_PREFIXES) {
    assertServed(`/${locale}${shape.path}${shape.subpaths ? '/(.*)' : ''}`);
  }
}

// Every shape's own address, and, where it has children, the wildcard too. A
// family that lists only its children leaves the bare root answering 404.
for (const shape of SERVED_ROUTE_SHAPES) {
  if (!shape.localized) continue;
  for (const locale of LOCALE_PREFIXES) {
    if (!shape.redirect) {
      assertServed(`/${locale}${shape.path}`);
      // The trailing-slash form of the same address answers the same page. A
      // shape added later without it would ship a 404 that renders correctly.
      assertServed(`/${locale}${shape.path}/`);
    }
    if (shape.subpaths) {
      assertServed(`/${locale}${shape.path}/(.*)`);
    }
  }
}

/**
 * The addresses that must exist whatever the table says.
 *
 * Rodaina found the bare role roots missing during verification on 2026-12-21:
 * the table listed only their children, so /en/student and its siblings would
 * have answered 404 on a direct load or a refresh, while a test that compares
 * the table with itself could not see the omission. These addresses are named
 * here, independently of the table, so dropping one fails the test even if the
 * table and vercel.json still agree with each other.
 */
const REQUIRED_ADDRESSES = [
  // '/' is deliberately absent: since 2026-12-22 the root is a host redirect to
  // /en or /ar, not a page served from the shell. It is asserted below.

  '/en',
  '/ar',
  '/en/admin',
  '/ar/admin',
  '/en/admin/(.*)',
  '/ar/admin/(.*)',
  '/en/student',
  '/ar/student',
  '/en/student/(.*)',
  '/ar/student/(.*)',
  '/en/trainer',
  '/ar/trainer',
  '/en/trainer/(.*)',
  '/ar/trainer/(.*)',
  '/en/guardian',
  '/ar/guardian',
  '/en/guardian/(.*)',
  '/ar/guardian/(.*)',
  '/en/supervisor',
  '/ar/supervisor',
  '/en/supervisor/(.*)',
  '/ar/supervisor/(.*)',
  '/en/placement-test',
  '/ar/placement-test',
  '/en/placement-test/certificate/(.*)',
  '/ar/placement-test/certificate/(.*)',
];
// The root: a permanent redirect to both locale homes, and no rewrite to the
// shell. A rewrite would answer 200 with the application title again.
assert.equal(destinationOf('/'), undefined, 'vercel.json still rewrites / to the shell');
const rootRedirects = vercelRedirects.filter((entry) => entry.source === '/');
assert.deepEqual(
  rootRedirects.map((entry) => ({ source: entry.source, destination: entry.destination, permanent: entry.permanent })),
  expectedRootRedirects().map((entry) => ({ source: entry.source, destination: entry.destination, permanent: entry.permanent })),
  'the root redirect table differs from src/app/publicRoutePaths.ts',
);
const englishRoot = rootRedirects.find((entry) => entry.destination === '/en') as
  | { has?: { type: string; key: string; value: string }[] }
  | undefined;
assert.ok(englishRoot, 'the root has no English branch');
assert.ok(
  (englishRoot.has ?? []).some(
    (condition) => condition.type === 'header' && condition.key === 'accept-language' && condition.value.startsWith('^'),
  ),
  'the English branch of the root redirect is not anchored on Accept-Language',
);

for (const address of REQUIRED_ADDRESSES) {
  assert.ok(destinationOf(address), `vercel.json does not serve ${address}, which the application must answer`);
  assertServed(address);
}

// Every exact address has a trailing-slash twin, the locale roots included. This
// is the guard for the regression found on the deployed build on 2026-12-21:
// /en/ and /en/about/ answered 404 while rendering the right page.
for (const rule of actual) {
  const source = rule.split(' ->')[0];
  if (source.endsWith('/') || source.includes('(.*)')) continue;
  const slashed = `${source}/`;
  const twin = actual.find((entry) => entry.startsWith(`${slashed} ->`));
  assert.ok(
    twin || vercelRedirects.some((entry) => entry.source === slashed),
    `${source} has no trailing-slash form`,
  );
  // The twin answers the same page as the bare form, not just some page.
  if (twin) assert.equal(twin.split(' -> ')[1], rule.split(' -> ')[1], `${slashed} answers a different page`);
}
for (const locale of LOCALE_PREFIXES) {
  assert.ok(actual.includes(`/${locale}/ -> /${locale}/index.html`), `vercel.json does not serve /${locale}/`);
}

// The certificate's trailing-slash form follows its redirect and must not be a
// rewrite: a rewrite there would render the not-found screen instead of sending
// the visitor to the test.
for (const locale of LOCALE_PREFIXES) {
  const slashed = `/${locale}/placement-test/certificate/`;
  assert.ok(!actual.some((rule) => rule.startsWith(`${slashed} ->`)), `${slashed} is served by a rewrite`);
  assert.ok(
    vercelRedirects.some((entry) => entry.source === slashed),
    `${slashed} does not follow the certificate redirect`,
  );
}

// The locale roots are pages, each served from its own file (owner request
// 2026-12-21, item 4). The locale-free root is not in this list any more: since
// 2026-12-22 it is a host redirect, asserted above.
for (const wanted of ['/en -> /en/index.html', '/ar -> /ar/index.html']) {
  assert.ok(actual.includes(wanted), `vercel.json does not serve ${wanted.split(' ->')[0]}`);
}

// The addresses that redirect instead of rendering. Asserted as redirects so a
// rewrite cannot quietly take their place, and asserted to be temporary so the
// status is a decision rather than a default.
for (const rule of expectedRedirects()) {
  const found = vercelRedirects.find((entry) => entry.source === rule.source);
  assert.ok(found, `vercel.json does not redirect ${rule.source}`);
  assert.equal(found.destination, rule.destination, `${rule.source} redirects to the wrong address`);
  const status = found.statusCode ?? (found.permanent === false ? 307 : 308);
  assert.equal(
    status,
    rule.permanent ? 308 : 307,
    `${rule.source} answers ${status}; the table asks for ${rule.permanent ? 308 : 307}`,
  );
}
assert.ok(expectedRedirects().length > 0, 'the table declares no redirect, so this check proves nothing');

// The coded address under a redirecting shape must still be served by a rewrite:
// a redirect that swallowed it would break every printed certificate.
for (const address of ['/en/placement-test/certificate/(.*) -> /index.html', '/ar/placement-test/certificate/(.*) -> /index.html']) {
  assert.ok(actual.includes(address), `vercel.json does not serve ${address.split(' ->')[0]}`);
}
for (const address of ['/en/placement-test/certificate -> /index.html', '/ar/placement-test/certificate -> /index.html']) {
  assert.ok(!actual.includes(address), `${address.split(' ->')[0]} is still a rewrite as well as a redirect`);
}

// The legacy redirects that take the retired static site to the React routes
// are not ours to drop.
for (const legacy of ['/web/', '/web/ar/index.html', '/web/digitalization.html']) {
  assert.ok(vercelRedirects.some((entry) => entry.source === legacy), `vercel.json lost the legacy redirect ${legacy}`);
}

// ── Prerendered pages (ق١٤, 2026-12-21) ─────────────────────────────────────
//
// The build writes one HTML file per route and language with the head in it, and
// these addresses are served from that file. The file's content is checked by
// scripts/verify-build-output.py and by curl against a served build; this checks
// that the routing table points at the files and at nothing else.

assert.equal(PRERENDERED_ADDRESSES.length, 24, 'the eleven public pages and the two locale homes, in two languages');
for (const address of PRERENDERED_ADDRESSES) {
  const file = `${address}/index.html`;
  assert.equal(destinationOf(address), file, `${address} is not served from its own file`);
  assert.equal(destinationOf(`${address}/`), file, `${address}/ is not served from its own file`);
}

// Both languages for every prerendered path, so a page added for one language
// alone cannot pass.
const prerenderedPaths = new Set(PRERENDERED_ADDRESSES.map((address) => address.replace(/^\/(en|ar)/, '')));
for (const path of prerenderedPaths) {
  for (const locale of LOCALE_PREFIXES) {
    assert.ok(prerendered.has(`/${locale}${path}`), `${path} is not prerendered in ${locale}`);
  }
}

// Nothing is prerendered that must not exist. The two hidden programmes have no
// address at all (owner decision 2026-12-21, D-02): not a file, not a rewrite.
for (const path of ['/digitalization', '/free-courses']) {
  for (const locale of LOCALE_PREFIXES) {
    assert.ok(!prerendered.has(`/${locale}${path}`), `/${locale}${path} is prerendered; the programme is closed`);
    assert.equal(destinationOf(`/${locale}${path}`), undefined, `/${locale}${path} is served; the programme is closed`);
  }
}

// Nor anything private: the sign-in page, the registration preview, the
// canonical dashboard alias and the five workspaces keep the shell. They carry
// noindex at runtime, and a prerendered file would be a page of their own.
for (const path of ['/login', '/dashboard', '/preview/registration', '/admin', '/student', '/trainer', '/guardian', '/supervisor']) {
  for (const locale of LOCALE_PREFIXES) {
    assert.ok(!prerendered.has(`/${locale}${path}`), `/${locale}${path} is private and must not be prerendered`);
    assert.ok(!PRERENDERED_FILES.has(`/${locale}${path}/index.html`), `/${locale}${path} has a prerendered file`);
  }
}

// Every rewrite points at the shell or at one of the 24 files. A destination
// that is neither would be a page nothing writes, and the host would answer 404
// for an address the site claims to serve.
for (const rule of actual) {
  const destination = rule.split(' -> ')[1];
  assert.ok(
    destination === '/index.html' || PRERENDERED_FILES.has(destination),
    `${rule.split(' ->')[0]} is served ${destination}, which is neither the shell nor a prerendered page`,
  );
}

console.log(
  `vercelRoutes: ${actual.length} rewrites match the ${SERVED_ROUTE_SHAPES.length} served route shapes, no catch-all, ${PRERENDERED_ADDRESSES.length} prerendered pages served from their own files`,
);
