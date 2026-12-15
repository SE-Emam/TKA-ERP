/**
 * Guardian contact request — public flow checks.
 *
 * Runs against a served build and needs no backend. It verifies the form, the
 * honesty of its three states (open, closed, unreachable), the localisation,
 * and that the first-contact form never asks for a national ID, a date of
 * birth, an address or student details.
 *
 * Run:
 *   npm run build && npm run preview -- --port 4173
 *   BASE_URL=http://127.0.0.1:4173 node tests/contact-request-flow.mjs
 *
 * EXPECT_STATE pins the state the deployment should be in: open, closed or
 * unavailable. Without it the script accepts whichever state it finds and
 * checks that the page is consistent with it.
 *
 * What this script cannot prove: whether the backend accepts the insert. It
 * reads what the page renders and, when a form is shown, that a submit ends in
 * a confirmation or a stated error. Server-side refusal is covered by
 * database/tests/contact_requests.sql.
 */
import { chromium } from 'playwright';

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:4173').replace(/\/$/, '');
const EXPECT = process.env.EXPECT_STATE || 'auto';

const results = [];
function check(ok, name, detail = '') {
  results.push({ ok: Boolean(ok), name, detail });
}

const FORBIDDEN_FIELD_NAMES = ['national-id', 'dob', 'address', 'email', 'student-name', 'whatsapp'];

async function fieldNames(page) {
  return page.$$eval('form input, form select, form textarea', (nodes) =>
    nodes.map((node) => node.getAttribute('name') || ''),
  );
}

/** Which state the page is in: open (a form), closed, unavailable, or checking. */
async function readState(page) {
  if ((await page.locator('form.panel-form input[name="guardian-name"]').count()) > 0) return 'open';
  const panel = page.locator('.contact-request-closed');
  if ((await panel.count()) > 0) {
    return (await panel.first().getAttribute('data-state')) || 'closed';
  }
  return 'checking';
}

async function runLocale(browser, locale, expectedState) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error).slice(0, 160)));

  await page.goto(`${BASE}/${locale}/contact-request`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);

  check((await page.locator('main h1').count()) === 1, `${locale}: exactly one h1`);
  check((await page.title()).includes('TKA Egypt'), `${locale}: document title carries the site name`, await page.title());

  const names = await fieldNames(page);
  for (const forbidden of FORBIDDEN_FIELD_NAMES) {
    check(!names.includes(forbidden), `${locale}: no "${forbidden}" field at first contact`);
  }

  // Copy honesty, in every state: no unconditional callback promise, and the
  // only route to admissions is labelled as information, not as a way to
  // register (registration is blocked for a new visitor).
  const bodyText = await page.locator('main').innerText();
  check(!/هنكلمك|we will call you/i.test(bodyText), `${locale}: no unconditional callback promise`);
  const admissionsLinks = page.locator('main a[href$="/admissions"]');
  const admissionsCount = await admissionsLinks.count();
  check(admissionsCount >= 1, `${locale}: the page links to the admissions information`, `${admissionsCount} links`);
  if (admissionsCount > 0) {
    const labels = await admissionsLinks.allInnerTexts();
    check(
      labels.every((label) => /معلومات|information/i.test(label)),
      `${locale}: every admissions link is labelled as information`,
      labels.join(' | '),
    );
  }

  const state = await readState(page);
  if (expectedState !== 'auto') {
    check(state === expectedState, `${locale}: page is in the expected "${expectedState}" state`, state);
  }
  check(state !== 'checking', `${locale}: the page settles on a state`, state);

  if (state === 'open') {
    check(
      /لو الأكاديمية قدرت تتابع|If the academy can follow up/i.test(bodyText),
      `${locale}: the open copy states the callback conditionally`,
    );
    check(names.includes('guardian-name'), `${locale}: guardian name field present`, names.join(','));
    check(names.includes('phone'), `${locale}: phone field present`);
    check(names.includes('consent'), `${locale}: consent field present`);

    // Empty submit reports the required answers and sends nothing.
    await page.getByRole('button', { name: /ابعت الطلب|Send the request/ }).click();
    await page.waitForTimeout(300);
    const alerts = await page.locator('.form-message.is-error').count();
    check(alerts >= 2, `${locale}: empty submit reports the missing fields`, `${alerts} alerts`);
    check((await page.locator('.contact-request-done').count()) === 0, `${locale}: empty submit does not confirm`);

    await page.fill('input[name="guardian-name"]', locale === 'ar' ? 'منى عادل' : 'Mona Adel');
    await page.fill('input[name="phone"]', '010 1234 5678');
    await page.check('input[name="consent"]');
    await page.getByRole('button', { name: /ابعت الطلب|Send the request/ }).click();
    await page.waitForTimeout(2500);

    const done = await page.locator('.contact-request-done').count();
    const status = await page.locator('.form-message').count();
    check(done === 1 || status >= 1, `${locale}: submit ends in a confirmation or a stated error`);
    if (done === 1) {
      const text = await page.locator('.contact-request-done').innerText();
      check(text.includes('+201012345678'), `${locale}: the confirmation names the normalized number`, text.slice(0, 120));
    }
  } else {
    const panel = page.locator('.contact-request-closed').first();
    check((await panel.count()) === 1, `${locale}: a stated "${state}" panel replaces the form`);
    const text = (await panel.innerText()).trim();
    check(text.length > 40, `${locale}: the panel explains the state`, text.slice(0, 120));
    check((await page.locator('form.panel-form').count()) === 0, `${locale}: no form is offered in the "${state}" state`);
    check((await panel.getByRole('link').count()) >= 1, `${locale}: the panel points to the admissions page`);
  }

  check(errors.length === 0, `${locale}: no uncaught page errors`, errors.join(' | '));
  await page.close();
  return state;
}

async function runInviteLink(browser, state) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(`${BASE}/ar/admissions`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);

  const invite = page.locator('.contact-request-invite');
  const count = await invite.count();
  if (state === 'open') {
    check(count === 1, 'admissions page offers the call request while the intake is open');
    if (count === 1) {
      await invite.getByRole('link').click();
      await page.waitForLoadState('networkidle');
      check(page.url().endsWith('/ar/contact-request'), 'the invite link opens the request page', page.url());
    }
  } else {
    check(count === 0, `admissions page does not advertise the call request while the intake is ${state}`);
  }
  await page.close();
}

async function runMobile(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(`${BASE}/ar/contact-request`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  check(overflow <= 1, 'ar mobile: no horizontal overflow', `${overflow}px`);
  await page.close();
}

const browser = await chromium.launch({ headless: true });
try {
  const arState = await runLocale(browser, 'ar', EXPECT);
  await runLocale(browser, 'en', EXPECT);
  await runInviteLink(browser, arState);
  await runMobile(browser);
} finally {
  await browser.close();
}

const failures = results.filter((result) => !result.ok);
for (const result of results) {
  console.log(`${result.ok ? 'PASS' : 'FAIL'} ${result.name}${result.detail ? ` — ${result.detail}` : ''}`);
}
console.log(`\n${results.length - failures.length}/${results.length} checks passed`);
if (failures.length > 0) process.exit(1);
