/**
 * D-02 with D-03 — the two hidden programmes must have no address.
 *
 * The pages /ar|/en/digitalization and /ar|/en/free-courses were live for
 * anyone holding the link while being absent from every list. The owner closed
 * the addresses on 2026-12-21 (superseding the 2026-12-17 decision to keep them
 * live and noindex). This check reads the real rendered site and fails when:
 *
 *   - a closed address renders anything other than the site's not-found screen;
 *   - a closed address still offers a registration button;
 *   - the language switcher carries a visitor from a closed address to the other
 *     language's copy of it (it must offer that language's home instead);
 *   - the programs page links to a closed programme;
 *   - the sitemap lists a closed programme.
 *
 * It cannot check the HTTP status: a dev or preview server answers every path
 * with 200 by design. The status is checked against the host's routing rules by
 * the D-01 evidence and, after a deploy, by curl.
 *
 *   npx vite preview --port 4173 &
 *   BASE_URL=http://127.0.0.1:4173 OUT_DIR=.evidence/d02 node --experimental-strip-types tests/verify-hidden-programme-routes.ts
 */
import { chromium } from 'playwright';
import * as fs from 'node:fs';
import * as path from 'node:path';

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:5173';
const OUT = process.env.OUT_DIR ?? '';

const CLOSED = ['digitalization', 'free-courses'] as const;
const NOT_FOUND: Record<'ar' | 'en', string> = {
  ar: 'الصفحة غير موجودة',
  en: 'Page not found',
};
const OTHER: Record<'ar' | 'en', string> = { ar: 'en', en: 'ar' };

const failures: string[] = [];
let checked = 0;

async function main() {
  if (OUT) fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true });

  for (const locale of ['ar', 'en'] as const) {
    for (const slug of CLOSED) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      const where = `/${locale}/${slug}`;
      try {
        await page.goto(`${BASE}${where}`, { waitUntil: 'load' });
        await page.waitForSelector('h1', { timeout: 20000 });
        checked += 1;

        const heading = ((await page.locator('h1').first().textContent()) ?? '').trim();
        if (heading !== NOT_FOUND[locale]) {
          failures.push(`${where}: renders "${heading}" instead of the not-found screen`);
        }

        const registration = await page.locator('a[href*="program="]').count();
        if (registration > 0) {
          failures.push(`${where}: still offers a registration link (${registration} found)`);
        }

        const switcher = await page.locator('.header-lang-btn').getAttribute('href');
        if (switcher !== `/${OTHER[locale]}`) {
          failures.push(
            `${where}: the language switcher points at "${switcher}", not at /${OTHER[locale]}`,
          );
        }

        console.log(`${where}: "${heading}", switcher -> ${switcher}`);
        if (OUT) {
          // Sections rise in on first sight (src/app/App.tsx); give the reveal a
          // moment so the screenshot shows the page a visitor sees.
          await page.waitForTimeout(900);
          await page.screenshot({ path: path.join(OUT, `closed-${locale}-${slug}.png`), fullPage: false });
        }
      } catch (error) {
        failures.push(`${where}: ${(error as Error).message}`);
      } finally {
        await page.close();
      }
    }

    // No list links to a closed programme.
    const programsPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    try {
      await programsPage.goto(`${BASE}/${locale}/programs`, { waitUntil: 'load' });
      await programsPage.waitForSelector('a[href]', { timeout: 20000 });
      const hrefs = await programsPage.locator('a[href]').evaluateAll((links) =>
        links.map((link) => (link as HTMLAnchorElement).getAttribute('href') ?? ''),
      );
      for (const slug of CLOSED) {
        const offending = hrefs.filter((href) => href.includes(`/${slug}`));
        if (offending.length) {
          failures.push(`/${locale}/programs links to the closed programme ${slug}`);
        }
      }
      console.log(`/${locale}/programs: ${hrefs.length} links, none to a closed programme`);
    } catch (error) {
      failures.push(`/${locale}/programs: ${(error as Error).message}`);
    } finally {
      await programsPage.close();
    }
  }

  // The sitemap never lists a closed programme.
  const sitemapPage = await browser.newPage();
  try {
    const response = await sitemapPage.request.get(`${BASE}/sitemap.xml`);
    const sitemap = await response.text();
    for (const slug of CLOSED) {
      if (sitemap.includes(`/${slug}<`)) failures.push(`sitemap.xml lists the closed programme ${slug}`);
    }
    const count = (sitemap.match(/<loc>/g) ?? []).length;
    console.log(`sitemap.xml: ${count} urls, no closed programme`);
  } catch (error) {
    failures.push(`sitemap.xml: ${(error as Error).message}`);
  } finally {
    await sitemapPage.close();
  }

  await browser.close();

  if (failures.length) {
    console.error(`\nFAILED (${failures.length} problems across ${checked} closed addresses)`);
    for (const failure of failures) console.error(`  - ${failure}`);
    process.exit(1);
  }
  console.log(`\nPASSED: ${checked} closed addresses answer the not-found screen, nothing links to them`);
}

void main();
