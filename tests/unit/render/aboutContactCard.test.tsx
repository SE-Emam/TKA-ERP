// Rendered-state test for the contact card at the bottom of the About page
// (owner instruction 2026-12-23).
//
// The card carries three channels — WhatsApp, Facebook and the academy email —
// and it is the one explicit exception to the rule that social links live in
// the footer only. These tests fail if the card goes missing from either
// language, if a destination drifts away from the file the footer reads, if the
// email stops being readable as an address, if the two languages mix, or if the
// card stops being the last thing on the page.
//
// Bundled and run by tests/unit/aboutContactCardRender.test.mjs.
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { LocaleProvider } from '../../../src/i18n/locale.tsx';
import { AboutPage } from '../../../src/pages/AboutPage.tsx';
import {
  CONTACT_EMAIL,
  CONTACT_EMAIL_HREF,
  FACEBOOK_URL,
  WHATSAPP_NUMBER,
  whatsappUrlFor,
} from '../../../src/lib/contactChannels.ts';

const results: string[] = [];
function test(name: string, fn: () => void) {
  fn();
  results.push(`PASS ${name}`);
}

/**
 * Renders the page for one language.
 *
 * react-router's Link warns that its layout effect does nothing on the server;
 * that is expected here, since only the markup is under test, so that one
 * message is dropped and every other console error is still printed.
 */
function render(locale: 'ar' | 'en'): string {
  const report = console.error;
  console.error = (...args: unknown[]) => {
    if (String(args[0]).includes('useLayoutEffect does nothing on the server')) return;
    report(...args);
  };
  try {
    return renderToStaticMarkup(
      <MemoryRouter initialEntries={[`/${locale}/about`]}>
        <LocaleProvider locale={locale} appPath="/about">
          <AboutPage />
        </LocaleProvider>
      </MemoryRouter>,
    );
  } finally {
    console.error = report;
  }
}

/** The card's own markup, from its <section> to the </section> that closes it. */
function card(html: string): string {
  const marker = html.indexOf('about-contact-title');
  assert.notEqual(marker, -1, 'the contact card heading is missing');
  const start = html.lastIndexOf('<section', marker);
  const end = html.indexOf('</section>', marker);
  assert.notEqual(end, -1, 'the contact card section is not closed');
  return html.slice(start, end + '</section>'.length);
}

const arPage = render('ar');
const enPage = render('en');
const arCard = card(arPage);
const enCard = card(enPage);

test('the card closes the page in both languages', () => {
  for (const [locale, page, markup] of [
    ['ar', arPage, arCard],
    ['en', enPage, enCard],
  ] as const) {
    // Nothing but the page's closing tags may follow the card: it is the last
    // section, not merely a section near the bottom.
    const after = page.slice(page.indexOf(markup) + markup.length);
    assert.equal(after.includes('<section'), false, `${locale}: another section follows the card`);
    // And it sits below the management-team card, which keeps its place.
    const team = page.indexOf(locale === 'ar' ? 'فريق الإدارة' : 'Management team');
    assert.ok(team !== -1, `${locale}: the management-team card disappeared`);
    assert.ok(page.indexOf(markup) > team, `${locale}: the card moved above the team card`);
  }
});

test('the heading is the page\'s own language', () => {
  assert.ok(arCard.includes('معلومات الاتصال'));
  assert.ok(enCard.includes('Contact details'));
});

test('exactly three channels, in the order WhatsApp, Facebook, email', () => {
  for (const [locale, markup] of [
    ['ar', arCard],
    ['en', enCard],
  ] as const) {
    const hrefs = [...markup.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
    assert.equal(hrefs.length, 3, `${locale}: the card carries ${hrefs.length} links, not three`);
    assert.equal(hrefs[0], whatsappUrlFor('general', locale), `${locale}: the WhatsApp link drifted`);
    assert.equal(hrefs[1], FACEBOOK_URL, `${locale}: the Facebook link drifted`);
    assert.equal(hrefs[2], CONTACT_EMAIL_HREF, `${locale}: the email link drifted`);
  }
});

test('the WhatsApp link is the footer\'s number, opened in a new tab', () => {
  for (const markup of [arCard, enCard]) {
    assert.ok(markup.includes(`https://wa.me/${WHATSAPP_NUMBER}?text=`));
    assert.ok(/rel="noopener noreferrer"/.test(markup));
  }
});

test('the email is readable as an address, not only clickable', () => {
  for (const [locale, markup] of [
    ['ar', arCard],
    ['en', enCard],
  ] as const) {
    // The visible label, in its own left-to-right box, once per card.
    assert.ok(
      markup.includes(`<bdi dir="ltr">${CONTACT_EMAIL}</bdi>`),
      `${locale}: the address is not shown as text`,
    );
    assert.equal(markup.split(`>${CONTACT_EMAIL}<`).length - 1, 1, `${locale}: the address is repeated`);
  }
});

test('no language leaks into the other page\'s card', () => {
  assert.equal(/[\u0600-\u06FF]/.test(enCard), false, 'Arabic copy on the English card');
  for (const english of ['Contact details', 'Message us on WhatsApp', 'Follow us on Facebook', 'For any question']) {
    assert.equal(arCard.includes(english), false, `English copy on the Arabic card: ${english}`);
  }
  for (const arabic of ['معلومات الاتصال', 'كلّمنا على واتساب', 'تابعنا على فيسبوك']) {
    assert.equal(enCard.includes(arabic), false, `Arabic copy on the English card: ${arabic}`);
  }
});

test('the Facebook link appears once on the page: the exception stays one link', () => {
  for (const [locale, page] of [
    ['ar', arPage],
    ['en', enPage],
  ] as const) {
    assert.equal(page.split(FACEBOOK_URL).length - 1, 1, `${locale}: the page carries more than one Facebook link`);
  }
});

test('the founder\'s word, photo and title are untouched', () => {
  assert.ok(arPage.includes('المهندس / إمام عبد العزيز'));
  assert.ok(arPage.includes('المدير التنفيذي والمؤسس لـ TKA-Egypt'));
  assert.ok(enPage.includes('Eng. Emam Abdullaziz'));
  assert.ok(enPage.includes('Founder &amp; CEO of TKA-Egypt') || enPage.includes('Founder & CEO of TKA-Egypt'));
});

for (const line of results) console.log(line);
console.log(`${results.length} rendered cases passed`);
