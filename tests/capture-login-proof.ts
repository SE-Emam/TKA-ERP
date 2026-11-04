import { chromium } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';

const SCREENSHOT_DIR = path.resolve('.tmp/screenshots');

async function main() {
  if (!fs.existsSync(SCREENSHOT_DIR)) {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  }

  const browser = await chromium.launch({ headless: true });

  const viewports = [
    { name: 'desktop', width: 1440, height: 900 },
    { name: 'tablet', width: 768, height: 1024 },
    { name: 'mobile', width: 390, height: 844 },
  ];

  for (const vp of viewports) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      locale: 'ar-EG',
    });
    const page = await context.newPage();
    await page.goto('http://127.0.0.1:4173/login');
    await page.waitForSelector('.auth-login-window', { timeout: 8000 });
    await page.waitForTimeout(400);

    // Save normal view with frame
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, `login-${vp.name}-framed.png`),
      fullPage: true,
    });
    console.log(`✓ Saved login-${vp.name}-framed.png`);

    // On desktop, trigger invalid login to test and capture error state
    if (vp.name === 'desktop') {
      await page.fill('input[type="email"]', 'wrong@example.com');
      await page.fill('input[type="password"]', 'WrongPass123!');
      await page.click('button[type="submit"]');

      // Wait for the error banner to appear
      await page.waitForSelector('.auth-login-alert-error', { timeout: 8000 });
      const errorText = await page.$eval('.auth-login-alert-error', (el) => el.textContent?.trim());
      console.log('Error message captured:', errorText);

      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, 'login-error-state.png'),
        fullPage: true,
      });
      console.log('✓ Saved login-error-state.png');
    }

    await context.close();
  }

  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
