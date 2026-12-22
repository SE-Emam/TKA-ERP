#!/usr/bin/env node
/**
 * Checks the status the host answers for each address, from the routing table
 * in vercel.json and the built site in dist/.
 *
 * IMPORTANT — what this proves. It simulates the host's documented precedence:
 * a real file first, then the rewrites in vercel.json, then 404.html with a 404
 * status (vercel.com/docs/routing/custom-404-pages). So it proves the routing
 * table and the published files agree with each other and produce the intended
 * statuses. It does not prove what the host itself answers: only a request to
 * the deployed site does that.
 *
 *   npm run build
 *   node scripts/check-route-status.mjs            # against dist/
 *   node scripts/check-route-status.mjs --dist dist
 *   node scripts/check-route-status.mjs --serve 4173   # leave it listening for curl
 *
 * After a deploy, check the same addresses on the site:
 *   curl -sI https://tka-egypt.com/en/tech-english                  # 200
 *   curl -sI https://tka-egypt.com/en/this-page-does-not-exist-xyz  # 404
 *   curl -sI https://tka-egypt.com/ar/student                       # 200  bare root
 *   curl -sI https://tka-egypt.com/en/admin                         # 200  bare root
 *   curl -sI https://tka-egypt.com/ar/student/courses               # 200  nested
 *   curl -sI https://tka-egypt.com/en/                             # 200  trailing slash
 *   curl -sI https://tka-egypt.com/ar/about/                       # 200  trailing slash
 *   curl -sI https://tka-egypt.com/en/placement-test/certificate    # 307 -> /en/placement-test
 *   curl -sI https://tka-egypt.com/ar/placement-test/certificate    # 307 -> /ar/placement-test
 *   curl -sI https://tka-egypt.com/en/placement-test/certificate/TGSN5JSC9S  # 200, the certificate
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const distIndex = args.indexOf('--dist');
const DIST = resolve(distIndex >= 0 ? args[distIndex + 1] : 'dist');
const serveIndex = args.indexOf('--serve');
const SERVE_PORT = serveIndex >= 0 ? Number(args[serveIndex + 1]) : 0;

/** Addresses that must answer 200, and addresses that must answer 404. */
const CASES = [
  // 2026-12-22: the root is a host redirect, not the shell. These cases drive
  // the Accept-Language condition in vercel.json through this model of the
  // host's order. The model runs locally, so it proves the table and the
  // anchoring, not the live host: Vercel's header matching is not executed here.
  { path: '/', headers: { 'accept-language': 'en-US,en;q=0.9' }, expect: 308, location: '/en' },
  { path: '/', headers: { 'accept-language': 'en' }, expect: 308, location: '/en' },
  { path: '/', headers: { 'accept-language': 'ar,en;q=0.5' }, expect: 308, location: '/ar' },
  { path: '/', headers: { 'accept-language': 'ar-EG,ar;q=0.9' }, expect: 308, location: '/ar' },
  { path: '/', headers: { 'accept-language': 'fr-FR,fr;q=0.9,en;q=0.8' }, expect: 308, location: '/ar' },
  { path: '/', expect: 308, location: '/ar' },
  { path: '/en', expect: 200 },
  { path: '/ar', expect: 200 },
  { path: '/en/about', expect: 200 },
  { path: '/ar/tech-english', expect: 200 },
  { path: '/en/admissions', expect: 200 },
  { path: '/ar/certificate', expect: 200 },
  { path: '/en/placement-test', expect: 200 },
  // The coded address must keep rendering the certificate: a redirect that
  // swallowed it would break every printed certificate.
  { path: '/en/placement-test/certificate/TGSN5JSC9S', expect: 200 },
  { path: '/ar/placement-test/certificate/TGSN5JSC9S', expect: 200 },
  { path: '/ar/login', expect: 200 },
  { path: '/en/dashboard', expect: 200 },
  { path: '/en/preview/registration', expect: 200 },
  { path: '/en/student/courses', expect: 200 },
  { path: '/ar/admin/students', expect: 200 },
  { path: '/en/gallery', expect: 200 },
  { path: '/ar/contact-request', expect: 200 },
  // A role family must answer at its own root: that is where a signed-in visitor
  // lands on a direct load or a refresh (found missing in verification,
  // 2026-12-21). Both languages, every family.
  { path: '/en/admin', expect: 200 },
  { path: '/ar/admin', expect: 200 },
  { path: '/en/student', expect: 200 },
  { path: '/ar/student', expect: 200 },
  { path: '/en/trainer', expect: 200 },
  { path: '/ar/trainer', expect: 200 },
  { path: '/en/guardian', expect: 200 },
  { path: '/ar/guardian', expect: 200 },
  { path: '/en/supervisor', expect: 200 },
  { path: '/ar/supervisor', expect: 200 },
  // The address without a code is not a page: it redirects to the test, in the
  // visitor's language, with a temporary status (owner decision 2026-12-21).
  { path: '/en/placement-test/certificate', expect: 307, location: '/en/placement-test' },
  { path: '/ar/placement-test/certificate', expect: 307, location: '/ar/placement-test' },
  // The trailing-slash form of every served address answers 200 and renders the
  // same page: /en/ and /en/about/ were 404 on the deployed build (2026-12-21).
  { path: '/en/', expect: 200 },
  { path: '/ar/', expect: 200 },
  { path: '/en/about/', expect: 200 },
  { path: '/ar/programs/', expect: 200 },
  { path: '/en/admissions/', expect: 200 },
  { path: '/en/student/', expect: 200 },
  { path: '/ar/admin/', expect: 200 },
  { path: '/en/student/courses/', expect: 200 },
  { path: '/en/placement-test/', expect: 200 },
  // The certificate's slash form follows its redirect rather than rendering.
  { path: '/en/placement-test/certificate/', expect: 307, location: '/en/placement-test' },
  { path: '/ar/placement-test/certificate/', expect: 307, location: '/ar/placement-test' },
  // A query string survives the rewrite.
  { path: '/en/admissions/?program=tech-english', expect: 200 },
  { path: '/en/this-page-does-not-exist-xyz', expect: 404 },
  { path: '/ar/nope', expect: 404 },
  { path: '/en/about/extra', expect: 404 },
  { path: '/en/tech-english/levels', expect: 404 },
  { path: '/assets/missing.js', expect: 404 },
  // The two hidden programmes are closed (owner decision 2026-12-21, 404 form):
  // their addresses answer 404 in both languages, together with the D-02 patch
  // that stops the application from rendering them.
  { path: '/en/digitalization', expect: 404 },
  { path: '/ar/digitalization', expect: 404 },
  { path: '/en/free-courses', expect: 404 },
  { path: '/ar/free-courses', expect: 404 },
];

/**
 * The public pages the build writes its own HTML file for, one per language
 * (owner decision 2026-12-21, ق١٤), and the two locale homes (owner request
 * 2026-12-21, item 4). Listed literally, not read from
 * src/app/publicRoutePaths.ts, so a page dropped from the table still fails.
 */
const PRERENDERED_PATHS = [
  '/', '/about', '/programs', '/tech-makers', '/techno-math', '/tech-english',
  '/admissions', '/contact-request', '/gallery', '/privacy', '/certificate',
  '/placement-test',
];
const LOCALES = ['en', 'ar'];

const config = JSON.parse(await readFile('vercel.json', 'utf8'));

// The table uses literal sources plus an optional trailing (.*); path-to-regexp
// compiles those to an anchored regular expression, which is what this mirrors.
function sourceToRegex(source) {
  const wildcard = '/(.*)';
  const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (source.endsWith(wildcard)) {
    return new RegExp(`^${escape(source.slice(0, -wildcard.length))}/.*$`);
  }
  return new RegExp(`^${escape(source)}$`);
}

const rewrites = (config.rewrites ?? []).map((rule) => ({
  regex: sourceToRegex(rule.source),
  destination: rule.destination,
}));

// Vercel evaluates redirects before the filesystem and before the rewrites, so
// they are matched first here too. That order is what lets the bare certificate
// address redirect while the coded address under it still renders.
// A `has` condition is part of the rule: Vercel applies the rule only when the
// condition matches the request. The only kind used here is a header regex, so
// that is the only kind modelled, and an unknown kind fails loudly rather than
// being ignored.
function conditionMatches(condition) {
  if (condition.type !== 'header') {
    throw new Error(`check-route-status: unsupported has.type ${JSON.stringify(condition.type)}`);
  }
  return (headers) => {
    const value = headers[String(condition.key).toLowerCase()];
    if (value === undefined) return false;
    return new RegExp(condition.value).test(String(value));
  };
}

const redirects = (config.redirects ?? []).map((rule) => ({
  regex: sourceToRegex(rule.source),
  destination: rule.destination,
  status: rule.statusCode ?? (rule.permanent === false ? 307 : 308),
  has: (rule.has ?? []).map(conditionMatches),
}));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
};

async function fileFor(pathname) {
  const candidates = [join(DIST, pathname), join(DIST, pathname, 'index.html')];
  for (const candidate of candidates) {
    try {
      const info = await stat(candidate);
      if (info.isFile()) return candidate;
    } catch {
      // not there; try the next candidate
    }
  }
  return null;
}

const server = createServer(async (request, response) => {
  const pathname = decodeURIComponent((request.url ?? '/').split('?')[0]);
  const redirect = redirects.find(
    (rule) => rule.regex.test(pathname) && rule.has.every((matches) => matches(request.headers)),
  );
  if (redirect) {
    response.writeHead(redirect.status, { location: redirect.destination });
    response.end();
    return;
  }
  const file = await fileFor(pathname);
  if (file) {
    const body = await readFile(file);
    const extension = file.slice(file.lastIndexOf('.'));
    response.writeHead(200, { 'content-type': MIME[extension] ?? 'application/octet-stream' });
    response.end(body);
    return;
  }
  const rewrite = rewrites.find((rule) => rule.regex.test(pathname));
  if (rewrite) {
    const body = await readFile(join(DIST, rewrite.destination));
    response.writeHead(200, { 'content-type': MIME['.html'] });
    response.end(body);
    return;
  }
  const notFound = await fileFor('/404.html');
  if (notFound) {
    const body = await readFile(notFound);
    response.writeHead(404, { 'content-type': MIME['.html'] });
    response.end(body);
    return;
  }
  response.writeHead(404, { 'content-type': 'text/plain' });
  response.end('Not Found');
});

await new Promise((done) => server.listen(SERVE_PORT, '127.0.0.1', done));
const { port } = server.address();

if (SERVE_PORT) {
  // Serving for curl: the raw response body is the evidence, so nothing is
  // asserted here. The checks run in the other mode.
  console.log(`serving ${DIST} on http://127.0.0.1:${port} — the host's order: redirects, files, rewrites, 404.html`);
  await new Promise(() => {});
}

let failures = 0;
for (const testCase of CASES) {
  const answer = await fetch(`http://127.0.0.1:${port}${testCase.path}`, {
    redirect: 'manual',
    headers: testCase.headers ?? {},
  });
  const status = answer.status;
  const location = answer.headers.get('location') ?? '';
  const statusOk = status === testCase.expect;
  const locationOk = testCase.location === undefined || location === testCase.location;
  const ok = statusOk && locationOk;
  if (!ok) failures += 1;
  const expected = testCase.location ? `${testCase.expect} -> ${testCase.location}` : String(testCase.expect);
  console.log(
    `${ok ? 'ok  ' : 'FAIL'} ${String(status).padEnd(3)} expected ${expected.padEnd(30)} ${testCase.path}${location ? ` (${location})` : ''}`,
  );
}

// The served document, not the rendered one. Each prerendered address has to
// carry its own head in the bytes the server sends, which is the whole point of
// the change: a crawler or a link preview never runs the application.
const bodyFailures = [];
async function bodyOf(path) {
  const answer = await fetch(`http://127.0.0.1:${port}${path}`, { redirect: 'manual' });
  return { status: answer.status, html: await answer.text() };
}
function pick(html, pattern) {
  return (html.match(pattern) ?? [])[1] ?? '';
}

for (const route of PRERENDERED_PATHS) {
  for (const locale of LOCALES) {
    // The locale home has no path segment of its own: /en, not /en/.
    const address = `/${locale}${route === '/' ? '' : route}`;
    const { status, html } = await bodyOf(address);
    const title = pick(html, /<title>([^<]+)<\/title>/);
    const ogTitle = pick(html, /property="og:title" content="([^"]*)"/);
    const ogLocale = pick(html, /property="og:locale" content="([^"]*)"/);
    const canonical = pick(html, /rel="canonical" href="([^"]*)"/);
    const robots = pick(html, /name="robots" content="([^"]*)"/);
    const problems = [];
    if (status !== 200) problems.push(`answers ${status}`);
    if (!title || !title.includes('TKA Egypt')) problems.push(`title ${JSON.stringify(title)}`);
    if (title !== ogTitle) problems.push(`og:title ${JSON.stringify(ogTitle)} differs from the title`);
    if (ogLocale !== (locale === 'ar' ? 'ar_EG' : 'en_US')) problems.push(`og:locale ${JSON.stringify(ogLocale)}`);
    if (canonical !== `https://tka-egypt.com${address}`) problems.push(`canonical ${JSON.stringify(canonical)}`);
    if (robots !== 'index, follow') problems.push(`robots ${JSON.stringify(robots)}`);
    if (!html.includes('<div id="root"></div>')) problems.push('the body is not the application shell');
    if (problems.length) bodyFailures.push(`${address}: ${problems.join('; ')}`);
    else console.log(`ok   body ${address} — ${JSON.stringify(title)}`);
  }
}

// The exact strings for one English and one Arabic page, so a wholesale title
// change cannot pass the checks above.
const EXACT = [
  ['/en', 'TKA Egypt | Learn, Make, Grow', "Explore TKA Egypt's learning programs and practical pathways."],
  ['/ar', 'TKA Egypt | تعلّم، أبدع، انمو', 'استكشف برامج التعلم والمسارات العملية في TKA Egypt.'],
  ['/en/about', 'About Us | TKA Egypt', 'Learn about TKA Egypt and our approach to practical learning.'],
  ['/ar/tech-english', 'تك إنجلش | TKA Egypt', 'ابنِ مهارات التواصل باللغة الإنجليزية في سياق تقني وعملي متقدم.'],
];
for (const [address, title, description] of EXACT) {
  const { html } = await bodyOf(address);
  if (!html.includes(`<title>${title}</title>`)) bodyFailures.push(`${address} does not carry the title ${title}`);
  if (!html.includes(`<meta name="description" content="${description}" />`)) {
    bodyFailures.push(`${address} does not carry the description ${description}`);
  }
}

// An address that was not prerendered still reaches the shell and still
// behaves: the same bytes the build publishes as index.html, with no head of
// its own — the application writes that at runtime.
const shell = await readFile(join(DIST, 'index.html'), 'utf8');
const shellBody = shell.slice(shell.indexOf('<body'));
for (const address of ['/en/student', '/ar/admin/students', '/en/login', '/en/dashboard']) {
  const { status, html } = await bodyOf(address);
  const problems = [];
  if (status !== 200) problems.push(`answers ${status}`);
  if (html.slice(html.indexOf('<body')) !== shellBody) problems.push('the body differs from the shell');
  if (pick(html, /rel="canonical" href="([^"]*)"/)) problems.push('carries a canonical link of its own');
  if (problems.length) bodyFailures.push(`${address}: ${problems.join('; ')}`);
  else console.log(`ok   shell ${address} — the published shell, unchanged`);
}

// An unknown address answers the shell with a 404, and the two closed
// programmes are unknown addresses.
for (const address of ['/en/this-page-does-not-exist-xyz', '/en/digitalization', '/ar/free-courses']) {
  const { status, html } = await bodyOf(address);
  const ok = status === 404 && html.slice(html.indexOf('<body')) === shellBody;
  if (!ok) bodyFailures.push(`${address}: answers ${status} and does not serve the not-found page`);
  else console.log(`ok   404  ${address} — not-found page with a 404 status`);
}

server.close();
console.log(
  `\n${CASES.length - failures}/${CASES.length} addresses answer the expected status from ${DIST}`,
);
console.log(`${PRERENDERED_PATHS.length * LOCALES.length + EXACT.length + 7 - bodyFailures.length}/${
  PRERENDERED_PATHS.length * LOCALES.length + EXACT.length + 7
} served documents carry the expected head`);
if (bodyFailures.length) {
  for (const item of bodyFailures) console.error(`FAIL ${item}`);
  process.exitCode = 1;
}
if (failures) {
  console.error('The routing table and the published files disagree with the intended statuses.');
  process.exit(1);
}
