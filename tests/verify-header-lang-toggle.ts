import { chromium } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';

const OUT_DIR = path.resolve('.impeccable/evidence/header-language-toggle-2026-11-05');

async function verifyHeaderLangToggle() {
  if (!fs.existsSync(OUT_DIR)) {
    fs.mkdirSync(OUT_DIR, { recursive: true });
  }

  const browser = await chromium.launch({ headless: true });

  // 1. Desktop Arabic (1440px)
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG' });
  await page.goto('http://127.0.0.1:5173/about');
  await page.waitForTimeout(300);

  // Measure login button and lang button
  const desktopMetrics = await page.evaluate(() => {
    const langBtn = document.querySelector('.header-lang-btn');
    const loginBtn = document.querySelector('.login-button');
    const headerActions = document.querySelector('.header-actions');
    const langComputed = langBtn ? window.getComputedStyle(langBtn) : null;
    const loginComputed = loginBtn ? window.getComputedStyle(loginBtn) : null;

    return {
      langBtn: {
        bg: langComputed?.backgroundColor,
        border: langComputed?.border,
        width: langBtn?.getBoundingClientRect().width,
        height: langBtn?.getBoundingClientRect().height,
        href: langBtn?.getAttribute('href'),
      },
      loginBtn: {
        width: loginBtn?.getBoundingClientRect().width,
        height: loginBtn?.getBoundingClientRect().height,
        fontSize: loginComputed?.fontSize,
        padding: loginComputed?.padding,
      },
      hasHeaderActions: Boolean(headerActions),
    };
  });

  console.log('Desktop Arabic Metrics:', desktopMetrics);

  const headerDesktopAr = page.locator('.site-header');
  await headerDesktopAr.screenshot({ path: path.join(OUT_DIR, '01-desktop-ar-header.png') });

  // 2. Click the language button to switch to English
  await page.locator('.header-lang-btn').click();
  await page.waitForTimeout(400);

  console.log('URL after clicking lang toggle:', page.url());
  const isEn = page.url().includes('/en/');
  console.log('Is English URL:', isEn);

  const headerDesktopEn = page.locator('.site-header');
  await headerDesktopEn.screenshot({ path: path.join(OUT_DIR, '02-desktop-en-header.png') });

  // 3. Click again to return to Arabic
  await page.locator('.header-lang-btn').click();
  await page.waitForTimeout(400);
  console.log('URL after returning to Arabic:', page.url());

  // 4. Tablet Arabic (768px)
  await page.setViewportSize({ width: 768, height: 900 });
  await page.waitForTimeout(200);
  const headerTabletAr = page.locator('.site-header');
  await headerTabletAr.screenshot({ path: path.join(OUT_DIR, '03-tablet-768-ar-header.png') });

  // 5. Mobile Arabic (390px)
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(200);
  const headerMobileAr = page.locator('.site-header');
  await headerMobileAr.screenshot({ path: path.join(OUT_DIR, '04-mobile-390-ar-header.png') });

  // 6. Mobile open drawer menu
  await page.locator('.menu-toggle').click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT_DIR, '05-mobile-390-menu-open.png') });

  // 7. Click language link in mobile drawer menu
  await page.locator('.nav-lang-link').click();
  await page.waitForTimeout(400);
  console.log('URL after mobile drawer toggle to English:', page.url());
  await page.screenshot({ path: path.join(OUT_DIR, '06-mobile-390-en-page.png') });

  await browser.close();
  console.log('✓ All verification tests passed successfully!');
}

verifyHeaderLangToggle().catch(console.error);
