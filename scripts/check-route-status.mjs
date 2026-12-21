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
 *
 * After a deploy, check the same addresses on the site:
 *   curl -sI https://tka-egypt.com/en/tech-english                  # 200
 *   curl -sI https://tka-egypt.com/en/this-page-does-not-exist-xyz  # 404
 *   curl -sI https://tka-egypt.com/ar/student                       # 200  bare root
 *   curl -sI https://tka-egypt.com/en/admin                         # 200  bare root
 *   curl -sI https://tka-egypt.com/ar/student/courses               # 200  nested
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

/** Addresses that must answer 200, and addresses that must answer 404. */
const CASES = [
  { path: '/', expect: 200 },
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
const redirects = (config.redirects ?? []).map((rule) => ({
  regex: sourceToRegex(rule.source),
  destination: rule.destination,
  status: rule.statusCode ?? (rule.permanent === false ? 307 : 308),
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
  const redirect = redirects.find((rule) => rule.regex.test(pathname));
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

await new Promise((done) => server.listen(0, '127.0.0.1', done));
const { port } = server.address();

let failures = 0;
for (const testCase of CASES) {
  const answer = await fetch(`http://127.0.0.1:${port}${testCase.path}`, { redirect: 'manual' });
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

server.close();
console.log(
  `\n${CASES.length - failures}/${CASES.length} addresses answer the expected status from ${DIST}`,
);
if (failures) {
  console.error('The routing table and the published files disagree with the intended statuses.');
  process.exit(1);
}
