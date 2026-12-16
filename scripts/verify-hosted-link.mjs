#!/usr/bin/env node
// Read-only verification of a deployed TKA-ERP link (Vercel site + Supabase project).
//
// Nothing here changes the deployment. Every network call is a GET or a POST to a
// read-only RPC. The script never inserts, updates or deletes anything, and it
// deliberately does not probe the contact-request write path: a refused write is
// only guaranteed refused while the gate is closed, so a probe that runs after
// someone opens the gate would create a real request. The gate boolean is checked
// instead, and scripts/verify-hosted-catalogue.sql checks the policy behind it.
//
// Usage:
//   node scripts/verify-hosted-link.mjs --site https://<deployment> \
//        --supabase https://<ref>.supabase.co --anon-key <public anon key>
//
//   node scripts/verify-hosted-link.mjs --static            # no network at all
//
// Options:
//   --site <url>        deployed site origin
//   --supabase <url>    Supabase project API URL
//   --anon-key <key>    public anon key (or SUPABASE_ANON_KEY in the environment)
//   --dist <dir>        built output to scan (default: ./dist when it exists)
//   --static            skip every network check
//   --owner-authorized  run the six Supabase checks. They are gated because they
//                       send POSTs to the live project and read its API with the
//                       project key; see the note above them.
//   --timeout <ms>      per request timeout (default 15000)
//
// Exit code 0 only when every check that ran passed.
//
// The six Supabase checks are gated behind --owner-authorized. Three of them are
// RPC POSTs and three read tables with the project's anon key, so they are not
// page reads. A refusal proves what the server said once; it does not prove that
// nothing happened. Only the project's owner can authorize spending the live
// project on that distinction, and the function set is proven by
// scripts/verify-hosted-catalogue.sql in the SQL editor instead.
//
// What this script cannot prove: the full set of anonymous-executable functions.
// PostgREST cannot list the catalogue, so the function checks below cover the
// signatures this repository knows about. The complete set is proven by
// scripts/verify-hosted-catalogue.sql, which must be run in the SQL editor.

import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

// ---------------------------------------------------------------------------
// Arguments
// ---------------------------------------------------------------------------
const argv = process.argv.slice(2);
function option(name, fallback = undefined) {
  const i = argv.indexOf(name);
  if (i === -1) return fallback;
  const value = argv[i + 1];
  if (!value || value.startsWith('--')) throw new Error(`${name} needs a value`);
  return value;
}
const STATIC_ONLY = argv.includes('--static');
const SITE = option('--site');
const SUPABASE = option('--supabase');
const ANON_KEY = option('--anon-key') ?? process.env.SUPABASE_ANON_KEY ?? '';
const DIST = option('--dist', 'dist');
const TIMEOUT = Number(option('--timeout', '15000'));
const OWNER_AUTHORIZED = argv.includes('--owner-authorized');

// ---------------------------------------------------------------------------
// Result plumbing
// ---------------------------------------------------------------------------
const results = [];
function record(scope, name, ok, detail) {
  results.push({ scope, name, ok, detail });
  const label = ok === null ? 'SKIP' : ok ? 'PASS' : 'FAIL';
  console.log(`${label} [${scope}] ${name}${detail ? `: ${detail}` : ''}`);
}
const pass = (scope, name, detail) => record(scope, name, true, detail);
const fail = (scope, name, detail) => record(scope, name, false, detail);
const skip = (scope, name, detail) => record(scope, name, null, detail);

// ---------------------------------------------------------------------------
// Shared patterns
// ---------------------------------------------------------------------------
// A price is a currency code next to a number, or an Arabic currency word. The
// bare word "price" is not a failure: the site legitimately says "No default
// prices; allowed currencies are EGP, SAR and AED." The site must not state an
// amount, and it must not contain a currency word at all.
const PRICE_PATTERNS = [
  { name: 'currency code before an amount', re: /\b(?:EGP|SAR|AED|USD|EUR|GBP)\s?[0-9]/i },
  { name: 'currency code after an amount', re: /[0-9]\s?(?:EGP|SAR|AED|USD|EUR|GBP)\b/i },
  { name: 'Arabic currency word', re: /(?:جنيه|ج\.م|ريال|درهم)/ },
];
const HONEST_CERT_MESSAGE = 'Certificate verification is not enabled yet.';
const LOCAL_SUPABASE = /127\.0\.0\.1:5432[0-9]/;

// Vercel writes a catch-all source as "/(.*)" and a subtree as "/assets/(.*)".
// The Cloudflare/Netlify _headers file writes the same rules as "/*" and
// "/assets/*". They mean the same thing, so compare on one normal form. Without
// this, a pattern change makes the comparison match nothing, and a check that
// compares against nothing passes.
function normaliseSource(source) {
  return String(source)
    .replace(/\/\(\.\*\)/g, '/*')
    .replace(/\/:[A-Za-z0-9_]*\*/g, '/*')
    .replace(/\/:[A-Za-z0-9_]*\+/g, '/*');
}

// The catch-all rule, in either shape. Returns null when the file has none.
function catchAllRule(vercel) {
  return (vercel.headers ?? []).find((rule) => normaliseSource(rule.source) === '/*') ?? null;
}

function findPrices(text) {
  const hits = [];
  for (const { name, re } of PRICE_PATTERNS) {
    const match = text.match(re);
    if (match) hits.push(`${name}: ${JSON.stringify(match[0])}`);
  }
  return hits;
}

async function fetchWithTimeout(url, init = {}) {
  return fetch(url, { ...init, redirect: init.redirect ?? 'manual', signal: AbortSignal.timeout(TIMEOUT) });
}

// ---------------------------------------------------------------------------
// Static checks: the repository's own declarations
// ---------------------------------------------------------------------------
async function staticChecks() {
  const scope = 'static';

  let vercel = null;
  try {
    vercel = JSON.parse(await readFile('vercel.json', 'utf8'));
    pass(scope, 'vercel.json parses');
  } catch (error) {
    fail(scope, 'vercel.json parses', error.message);
    return;
  }

  // Every header rule in public/_headers must exist in vercel.json with the same
  // value. Vercel does not read _headers; a header that only lives there is not
  // served.
  let headersText = '';
  try {
    headersText = await readFile(path.join('public', '_headers'), 'utf8');
  } catch {
    fail(scope, 'public/_headers exists');
  }
  if (headersText) {
    const declared = new Map();
    for (const rule of vercel.headers ?? []) {
      declared.set(normaliseSource(rule.source), Object.fromEntries((rule.headers ?? []).map((h) => [h.key, h.value])));
    }
    if (!declared.has('/*')) {
      fail(scope, 'vercel.json has a catch-all header rule', 'no /* or /(.*) rule, so every header check would compare against nothing');
    } else {
      pass(scope, 'vercel.json has a catch-all header rule');
    }
    let source = null;
    let mismatches = 0;
    let compared = 0;
    for (const raw of headersText.split('\n')) {
      if (!raw.trim() || raw.trimStart().startsWith('#')) continue;
      if (!raw.startsWith(' ') && !raw.startsWith('\t')) {
        source = normaliseSource(raw.trim());
        if (!declared.has(source)) {
          mismatches += 1;
          console.log(`     vercel.json has no header rule for ${source}`);
        }
        continue;
      }
      const index = raw.indexOf(':');
      if (index === -1) continue;
      const key = raw.slice(0, index).trim();
      const value = raw.slice(index + 1).trim();
      compared += 1;
      const served = declared.get(source)?.[key];
      if (served !== value) {
        mismatches += 1;
        console.log(`     ${source} ${key} differs from vercel.json`);
      }
    }
    if (mismatches === 0) pass(scope, 'public/_headers repeated in vercel.json', `${compared} header values match`);
    else fail(scope, 'public/_headers repeated in vercel.json', `${mismatches} differences`);
  }

  // The SPA fallback and the legacy redirects must be declared for Vercel.
  const rewriteOk = (vercel.rewrites ?? []).some(
    (r) => normaliseSource(r.source) === '/*' && r.destination === '/index.html',
  );
  rewriteOk ? pass(scope, 'vercel.json declares the SPA fallback') : fail(scope, 'vercel.json declares the SPA fallback');

  const redirects = new Set((vercel.redirects ?? []).map((r) => r.source));
  const required = ['/web/', '/web/index.html', '/web/certificate.html', '/web/ar/index.html', '/web/ar/certificate.html'];
  const missing = required.filter((r) => !redirects.has(r));
  missing.length === 0
    ? pass(scope, 'vercel.json covers the legacy redirects', `${redirects.size} rules`)
    : fail(scope, 'vercel.json covers the legacy redirects', `missing ${missing.join(', ')}`);

  // Built output, when present.
  if (!existsSync(DIST)) {
    skip(scope, 'built output scanned', `${DIST} not found`);
    return;
  }
  const htmlFiles = [];
  const assetFiles = [];
  async function walk(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (/\.(html|js|css)$/.test(entry.name)) {
        if (entry.name.endsWith('.html')) htmlFiles.push(full);
        else assetFiles.push(full);
      }
    }
  }
  await walk(DIST);

  const legacy = htmlFiles.filter((f) => /(^|\/)(web|design-preview)\//.test(f));
  legacy.length === 0
    ? pass(scope, 'no legacy static pages in the build')
    : fail(scope, 'no legacy static pages in the build', legacy.slice(0, 3).join(', '));

  let priceHits = [];
  for (const file of [...htmlFiles, ...assetFiles]) {
    const text = await readFile(file, 'utf8').catch(() => '');
    for (const hit of findPrices(text)) priceHits.push(`${file}: ${hit}`);
  }
  priceHits.length === 0
    ? pass(scope, 'no prices in the built output')
    : fail(scope, 'no prices in the built output', priceHits.slice(0, 5).join(' | '));
}

// ---------------------------------------------------------------------------
// Live site checks
// ---------------------------------------------------------------------------
function headerExpectations(vercel) {
  const rule = catchAllRule(vercel);
  if (!rule) return null;
  return Object.fromEntries((rule.headers ?? []).map((h) => [h.key.toLowerCase(), h.value]));
}

async function siteChecks(vercel) {
  const scope = 'site';
  if (!SITE) {
    skip(scope, 'deployed site checks', 'no --site given');
    return;
  }
  const origin = SITE.replace(/\/+$/, '');
  const expected = headerExpectations(vercel);
  if (!expected) {
    fail(scope, 'security headers', 'vercel.json has no catch-all header rule to compare against');
  }

  // 1. Security headers, on the root and on a deep route.
  for (const route of expected ? ['/', '/en/certificate'] : []) {
    let response;
    try {
      response = await fetchWithTimeout(origin + route);
    } catch (error) {
      fail(scope, `security headers on ${route}`, `request failed: ${error.message}`);
      continue;
    }
    const wrong = [];
    for (const [key, value] of Object.entries(expected)) {
      const served = response.headers.get(key);
      if (served !== value) wrong.push(`${key}${served === null ? ' missing' : ' differs'}`);
    }
    if (wrong.length === 0) pass(scope, `security headers on ${route}`, `${Object.keys(expected).length} headers match vercel.json`);
    else fail(scope, `security headers on ${route}`, wrong.join(', '));
  }

  // 2. Redirects, without following them.
  const redirects = [
    ['/web/index.html', '/en'],
    ['/web/certificate.html', '/en/certificate'],
    ['/web/ar/certificate.html', '/ar/certificate'],
  ];
  for (const [from, to] of redirects) {
    try {
      const response = await fetchWithTimeout(origin + from);
      const location = response.headers.get('location') ?? '';
      const permanent = response.status === 301 || response.status === 308;
      const lands = location.replace(/\/+$/, '') === to || location.endsWith(to);
      if (permanent && lands) pass(scope, `redirect ${from}`, `${response.status} to ${location}`);
      else fail(scope, `redirect ${from}`, `status ${response.status} location ${location || 'none'}`);
    } catch (error) {
      fail(scope, `redirect ${from}`, `request failed: ${error.message}`);
    }
  }

  // 3. The app shell is served on a deep route, and the cache rules hold.
  let shell = '';
  try {
    const response = await fetchWithTimeout(origin + '/en/certificate');
    shell = await response.text();
    const isHtml = (response.headers.get('content-type') ?? '').includes('text/html');
    if (response.status === 200 && isHtml && shell.includes('id="root"')) {
      pass(scope, 'deep route serves the app shell');
    } else {
      fail(scope, 'deep route serves the app shell', `status ${response.status}`);
    }
  } catch (error) {
    fail(scope, 'deep route serves the app shell', `request failed: ${error.message}`);
  }

  try {
    const response = await fetchWithTimeout(origin + '/index.html');
    const cache = response.headers.get('cache-control') ?? '';
    if (cache.includes('no-cache')) pass(scope, '/index.html is not cached', cache);
    else fail(scope, '/index.html is not cached', cache || 'no Cache-Control');
  } catch (error) {
    fail(scope, '/index.html is not cached', `request failed: ${error.message}`);
  }

  // 4. The served bundle: the honest certificate state ships, and no prices do.
  const scriptMatch = shell.match(/<script[^>]+src="(\/assets\/[^"]+\.js)"/);
  if (!scriptMatch) {
    fail(scope, 'entry bundle found in the shell', 'no /assets/*.js script tag');
    return;
  }
  const entryUrl = origin + scriptMatch[1];
  try {
    const entryResponse = await fetchWithTimeout(entryUrl);
    const entryText = await entryResponse.text();
    const cache = entryResponse.headers.get('cache-control') ?? '';
    if (cache.includes('immutable')) pass(scope, 'hashed assets are immutable', cache);
    else fail(scope, 'hashed assets are immutable', cache || 'no Cache-Control');

    // Follow the lazy chunks the entry references, so the scan covers the whole
    // served application, not only the first file.
    const chunkPaths = [...new Set(
      [...entryText.matchAll(/assets\/[A-Za-z0-9._-]+\.(?:js|css)/g)].map((m) => m[0]),
    )].slice(0, 40);

    const texts = [{ url: entryUrl, text: entryText }];
    for (const chunk of chunkPaths) {
      try {
        const response = await fetchWithTimeout(`${origin}/${chunk}`);
        if (response.ok) texts.push({ url: `${origin}/${chunk}`, text: await response.text() });
      } catch {
        // A chunk that does not load is reported by the browser, not here.
      }
    }

    const honest = texts.some(({ text }) => text.includes(HONEST_CERT_MESSAGE));
    honest
      ? pass(scope, 'certificate page ships its honest not-enabled message')
      : fail(scope, 'certificate page ships its honest not-enabled message', `scanned ${texts.length} files`);

    const priceHits = [];
    const localHits = [];
    for (const { url, text } of texts) {
      for (const hit of findPrices(text)) priceHits.push(`${url}: ${hit}`);
      if (LOCAL_SUPABASE.test(text)) localHits.push(url);
    }
    priceHits.length === 0
      ? pass(scope, 'no prices in the served output', `${texts.length} files scanned`)
      : fail(scope, 'no prices in the served output', priceHits.slice(0, 5).join(' | '));
    localHits.length === 0
      ? pass(scope, 'no local Supabase URL in the served output')
      : fail(scope, 'no local Supabase URL in the served output', localHits.join(', '));
  } catch (error) {
    fail(scope, 'served bundle scanned', `request failed: ${error.message}`);
  }
}

// ---------------------------------------------------------------------------
// Live Supabase checks (anon key only, read-only)
// ---------------------------------------------------------------------------
async function rpc(url, body) {
  return fetchWithTimeout(`${url}/rest/v1/rpc/${body.fn}`, {
    method: 'POST',
    headers: {
      apikey: ANON_KEY,
      Authorization: `Bearer ${ANON_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body.args),
  });
}

async function supabaseChecks() {
  const scope = 'supabase';
  if (!SUPABASE) {
    skip(scope, 'deployed project checks', 'no --supabase given');
    return;
  }
  if (!ANON_KEY) {
    skip(scope, 'deployed project checks', 'no anon key given');
    return;
  }
  const url = SUPABASE.replace(/\/+$/, '');

  if (!OWNER_AUTHORIZED) {
    skip(
      scope,
      'deployed project checks',
      'needs --owner-authorized: three RPC POSTs and three table reads against the live project. ' +
        'A refusal proves what the server said once, not that nothing happened. ' +
        'For the function set use scripts/verify-hosted-catalogue.sql in the SQL editor.',
    );
    return;
  }
  console.log(
    `     owner-authorized mode: the operator asserts they own ${url} and have authorized ` +
      'three RPC POSTs and three table reads against it.',
  );

  // 1. The certificate gate is closed, and the refusal is the honest one.
  try {
    const response = await rpc(url, {
      fn: 'public_certificate_lookup',
      args: { p_search_mode: 'number', p_search_value: 'VERIFY-NOT-A-CERTIFICATE' },
    });
    const body = await response.text();
    if (response.ok) {
      fail(scope, 'certificate gate closed', 'the lookup answered 200: the gate is open');
    } else if (/not enabled/i.test(body)) {
      pass(scope, 'certificate gate closed', `HTTP ${response.status}, "not enabled"`);
    } else if (/could not find the function/i.test(body)) {
      fail(scope, 'certificate gate closed', 'the function is missing from the project');
    } else {
      fail(scope, 'certificate gate closed', `HTTP ${response.status}: ${body.slice(0, 160)}`);
    }
  } catch (error) {
    fail(scope, 'certificate gate closed', `request failed: ${error.message}`);
  }

  // 2. The legacy single-argument lookup is absent from the catalogue. PostgREST
  //    answers 404 PGRST202 when the signature does not exist, and 401/403
  //    "permission denied for function" when it exists but the role may not call
  //    it. The second case is a failure: the function is still deployed.
  try {
    const response = await rpc(url, {
      fn: 'public_certificate_lookup',
      args: { p_certificate_number: 'VERIFY-LEGACY-ABSENT' },
    });
    const body = await response.text();
    if (response.status === 404 || /PGRST202|could not find the function/i.test(body)) {
      pass(scope, 'legacy single-argument lookup absent');
    } else if (/permission denied for function/i.test(body)) {
      fail(scope, 'legacy single-argument lookup absent', 'the signature still exists, only revoked');
    } else if (response.ok) {
      fail(scope, 'legacy single-argument lookup absent', 'the legacy call answered 200');
    } else {
      fail(scope, 'legacy single-argument lookup absent', `HTTP ${response.status}: ${body.slice(0, 160)}`);
    }
  } catch (error) {
    fail(scope, 'legacy single-argument lookup absent', `request failed: ${error.message}`);
  }

  // 3. The contact request gate is closed. The RPC returns one boolean.
  try {
    const response = await rpc(url, { fn: 'contact_requests_accepting', args: {} });
    const body = (await response.text()).trim();
    if (response.ok && body === 'false') pass(scope, 'contact request gate closed');
    else if (response.ok && body === 'true') fail(scope, 'contact request gate closed', 'the gate is open');
    else fail(scope, 'contact request gate closed', `HTTP ${response.status}: ${body.slice(0, 160)}`);
  } catch (error) {
    fail(scope, 'contact request gate closed', `request failed: ${error.message}`);
  }

  // 4. Anonymous cannot read the contact requests back. This is a read, so it is
  //    safe to run whatever the gate says.
  try {
    const response = await fetchWithTimeout(`${url}/rest/v1/contact_requests?select=id&limit=1`, {
      headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}` },
    });
    const body = await response.text();
    if (response.ok) fail(scope, 'anonymous cannot read contact requests', `answered 200: ${body.slice(0, 120)}`);
    else pass(scope, 'anonymous cannot read contact requests', `HTTP ${response.status}`);
  } catch (error) {
    fail(scope, 'anonymous cannot read contact requests', `request failed: ${error.message}`);
  }

  // 5. The public catalogue still works, so a failing site is not mistaken for a
  //    closed project.
  try {
    const response = await fetchWithTimeout(`${url}/rest/v1/programs?select=id&limit=1`, {
      headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}` },
    });
    if (response.ok) pass(scope, 'anonymous can read the public program catalog');
    else fail(scope, 'anonymous can read the public program catalog', `HTTP ${response.status}`);
  } catch (error) {
    fail(scope, 'anonymous can read the public program catalog', `request failed: ${error.message}`);
  }

  // 6. The anon key is not a service role key. A service role key would let anon
  //    read a table that no policy exposes.
  try {
    const response = await fetchWithTimeout(`${url}/rest/v1/profiles?select=id&limit=1`, {
      headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}` },
    });
    const body = await response.text();
    if (response.ok) fail(scope, 'anon key cannot read profiles', `answered 200: this key is not an anon key`);
    else pass(scope, 'anon key cannot read profiles', `HTTP ${response.status}`);
  } catch (error) {
    fail(scope, 'anon key cannot read profiles', `request failed: ${error.message}`);
  }
}

// ---------------------------------------------------------------------------
async function main() {
  if (!STATIC_ONLY && !SITE && !SUPABASE) {
    console.error('Nothing to check. Pass --site and/or --supabase, or --static.');
    process.exit(2);
  }
  if (Number.isNaN(TIMEOUT) || TIMEOUT <= 0) {
    console.error('--timeout must be a positive number of milliseconds.');
    process.exit(2);
  }

  console.log(`TKA-ERP hosted link verification (${STATIC_ONLY ? 'static only' : 'static + live'})\n`);

  let vercel = null;
  try {
    vercel = JSON.parse(await readFile('vercel.json', 'utf8'));
  } catch {
    vercel = null;
  }
  await staticChecks();

  if (!STATIC_ONLY) {
    if (vercel) await siteChecks(vercel);
    else skip('site', 'deployed site checks', 'vercel.json could not be read');
    await supabaseChecks();
  }

  const failed = results.filter((r) => r.ok === false);
  const passed = results.filter((r) => r.ok === true);
  const skipped = results.filter((r) => r.ok === null);
  console.log(`\n${passed.length} passed, ${failed.length} failed, ${skipped.length} skipped.`);
  if (failed.length > 0) {
    console.log('\nFailed:');
    for (const item of failed) console.log(`  [${item.scope}] ${item.name}: ${item.detail ?? ''}`);
    process.exit(1);
  }
  console.log('\nEvery check that ran passed. Run scripts/verify-hosted-catalogue.sql for the function set.');
}

main().catch((error) => {
  console.error(`verification could not run: ${error.message}`);
  process.exit(2);
});
