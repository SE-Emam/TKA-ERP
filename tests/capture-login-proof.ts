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
    await page.waitForTimeout(500);

    // Verify footer hidden state
    const footerVisible = await page.evaluate(() => {
      const el = document.querySelector('.home-footer-frame');
      if (!el) return false;
      const style = window.getComputedStyle(el);
      return style.display !== 'none' && style.visibility !== 'hidden';
    });
    console.log(`[${vp.name}] Footer visible: ${footerVisible} (expected false)`);

    // Verify hero banner absent
    const heroBannerPresent = await page.evaluate(() => {
      return Boolean(document.querySelector('.page-banner, .hero-section'));
    });
    console.log(`[${vp.name}] Hero banner present: ${heroBannerPresent} (expected false)`);

    // Verify WhatsApp link present
    const whatsappLinkInfo = await page.evaluate(() => {
      const link = document.querySelector('.auth-whatsapp-link') as HTMLAnchorElement | null;
      if (!link) return null;
      const style = window.getComputedStyle(link);
      return {
        href: link.href,
        text: link.textContent?.trim(),
        color: style.color,
      };
    });
    console.log(`[${vp.name}] WhatsApp link:`, whatsappLinkInfo);

    // Save standard view screenshot
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, `login-${vp.name}.png`),
      fullPage: true,
    });
    console.log(`✓ Saved login-${vp.name}.png`);

    // Test hover on submit button
    if (vp.name === 'desktop') {
      const btn = await page.$('.auth-login-btn');
      if (btn) {
        await btn.hover();
        await page.waitForTimeout(300);
        const btnHoverStyle = await page.evaluate(() => {
          const b = document.querySelector('.auth-login-btn');
          if (!b) return null;
          const style = window.getComputedStyle(b);
          return {
            backgroundColor: style.backgroundColor,
            color: style.color,
            transform: style.transform,
          };
        });
        console.log('Desktop button hover style:', btnHoverStyle);
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, `login-${vp.name}-hover.png`),
          fullPage: true,
        });
        console.log(`✓ Saved login-${vp.name}-hover.png`);
      }
    }

    await context.close();
  }

  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
