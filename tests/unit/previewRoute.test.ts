// The registration preview route: who may open it, and what it can never do.
//
// Owner decision 2026-12-20: the form is reviewed on an administrator-only route
// while the public intake stays closed. The route is not a way round the gate.
//
// Run with: node --experimental-strip-types tests/unit/previewRoute.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PREVIEW_ALLOWED_ROLE,
  PREVIEW_REGISTRATION_PATH,
  PREVIEW_ROBOTS,
  mayUsePreviewRoute,
  previewNotice,
  previewReceipt,
  previewSendsApplication,
} from '../../src/lib/previewRoute.ts';
// seo.ts is read as source rather than imported: it pulls the browser-side
// metadata helpers in, and what this test needs to hold is one line of policy.
const SEO_SOURCE = readFileSync(new URL('../../src/lib/seo.ts', import.meta.url), 'utf8');

let checks = 0;
function check(name: string, run: () => void) {
  run();
  checks += 1;
  console.log(`ok ${checks} - ${name}`);
}

check('only an administrator may open the preview', () => {
  assert.equal(mayUsePreviewRoute({ signedIn: true, roles: ['admin'] }), true);
  assert.equal(mayUsePreviewRoute({ signedIn: true, roles: ['supervisor', 'admin'] }), true);
  assert.equal(mayUsePreviewRoute({ signedIn: true, roles: ['student'] }), false);
  assert.equal(mayUsePreviewRoute({ signedIn: true, roles: ['guardian'] }), false);
  assert.equal(mayUsePreviewRoute({ signedIn: true, roles: ['trainer'] }), false);
  assert.equal(mayUsePreviewRoute({ signedIn: true, roles: ['supervisor'] }), false);
  assert.equal(mayUsePreviewRoute({ signedIn: true, roles: [] }), false);
});

check('a visitor who is not signed in may not open it', () => {
  assert.equal(mayUsePreviewRoute({ signedIn: false, roles: [] }), false);
  assert.equal(mayUsePreviewRoute({ signedIn: false, roles: ['admin'] }), false);
});

check('the preview never sends an application', () => {
  // If this ever returns true, the preview becomes a way to create a real
  // application while the public intake is closed.
  assert.equal(previewSendsApplication(), false);
});

check('the preview path is listed as a private path, so it is noindex and nofollow', () => {
  assert.equal(PREVIEW_REGISTRATION_PATH, '/preview/registration');
  assert.equal(PREVIEW_ROBOTS, 'noindex, nofollow');
  const prefixes = SEO_SOURCE.match(/const PRIVATE_PREFIXES = \[([^\]]+)\]/);
  assert.ok(prefixes, 'the private path list is gone from seo.ts');
  assert.match(prefixes[1], /'\/preview'/, 'the preview path is not private in seo.ts');
  // The public admissions route must not have been swept in with it.
  assert.doesNotMatch(prefixes[1], /'\/admissions'/);
});

check('robots.txt keeps crawlers off the preview', () => {
  const robots = readFileSync(new URL('../../public/robots.txt', import.meta.url), 'utf8');
  assert.match(robots, /^Disallow: \/preview\/$/m);
  // The rest of the site stays open.
  assert.match(robots, /^Allow: \/$/m);
});

check('the preview says what it is, in both languages', () => {
  for (const locale of ['ar', 'en']) {
    const notice = previewNotice(locale);
    assert.ok(notice.length > 30, `${locale}: notice too short`);
  }
  assert.match(previewNotice('ar'), /[\u0600-\u06FF]/);
  assert.match(previewNotice('en'), /[A-Za-z]/);
  assert.doesNotMatch(previewNotice('ar'), /[A-Za-z]{3,}/, 'Arabic notice carries Latin words');
  // No technical wording: nothing about routes, endpoints, databases or keys.
  for (const locale of ['ar', 'en']) {
    const text = `${previewNotice(locale)} ${previewReceipt(locale)}`.toLowerCase();
    for (const word of ['api', 'endpoint', 'database', 'supabase', 'sql', 'token', 'route']) {
      assert.equal(text.includes(word), false, `${locale}: technical word "${word}" shown to a person`);
    }
  }
});

check('the receipt says plainly that nothing was saved or sent', () => {
  assert.match(previewReceipt('en'), /no application was saved/i);
  assert.match(previewReceipt('ar'), /مفيش طلب اتسجل/);
});

check('the allowed role is named once, as admin', () => {
  assert.equal(PREVIEW_ALLOWED_ROLE, 'admin');
});

console.log(`\n${checks} checks passed.`);
