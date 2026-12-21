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
  expectedRewrites,
  LOCALE_PREFIXES,
  SERVED_ROUTE_SHAPES,
} from '../../src/app/publicRoutePaths.ts';

const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
  rewrites?: { source: string; destination: string }[];
};
const actual = (vercel.rewrites ?? []).map((rule) => `${rule.source} -> ${rule.destination}`);
const expected = expectedRewrites().map((rule) => `${rule.source} -> ${rule.destination}`);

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
    const wanted = `/${locale}${shape.path}${shape.subpaths ? '/(.*)' : ''} -> /index.html`;
    assert.ok(actual.includes(wanted), `vercel.json does not serve ${wanted.split(' ->')[0]}`);
  }
}

// Every shape's own address, and, where it has children, the wildcard too. A
// family that lists only its children leaves the bare root answering 404.
for (const shape of SERVED_ROUTE_SHAPES) {
  if (!shape.localized) continue;
  for (const locale of LOCALE_PREFIXES) {
    if (!shape.redirect) {
      const bare = `/${locale}${shape.path} -> /index.html`;
      assert.ok(actual.includes(bare), `vercel.json does not serve the bare root ${bare.split(' ->')[0]}`);
    }
    if (shape.subpaths) {
      const nested = `/${locale}${shape.path}/(.*) -> /index.html`;
      assert.ok(
        actual.includes(nested),
        `vercel.json does not serve the addresses under ${nested.split(' ->')[0]}`,
      );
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
  '/',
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
for (const address of REQUIRED_ADDRESSES) {
  assert.ok(
    actual.includes(`${address} -> /index.html`),
    `vercel.json does not serve ${address}, which the application must answer`,
  );
}

// The root and the locale roots, which the application forwards on its own.
for (const wanted of ['/ -> /index.html', '/en -> /index.html', '/ar -> /index.html']) {
  assert.ok(actual.includes(wanted), `vercel.json does not serve ${wanted.split(' ->')[0]}`);
}

// The addresses that redirect instead of rendering. Asserted as redirects so a
// rewrite cannot quietly take their place, and asserted to be temporary so the
// status is a decision rather than a default.
const vercelRedirects =
  (vercel as { redirects?: { source: string; destination: string; permanent?: boolean; statusCode?: number }[] })
    .redirects ?? [];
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

console.log(
  `vercelRoutes: ${actual.length} rewrites match the ${SERVED_ROUTE_SHAPES.length} served route shapes, no catch-all`,
);
