import { chromium } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';

const SCREENSHOT_DIR = path.resolve('.tmp/screenshots/compact-footer');

async function main() {
  if (!fs.existsSync(SCREENSHOT_DIR)) {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  }

  const browser = await chromium.launch({ headless: true });

  async function login(page: any, email: string = 'student@tka.test', pass: string = 'TkaAdmin2026!') {
    await page.goto('http://127.0.0.1:5173/ar/login');
    await page.waitForSelector('input[type="email"]', { timeout: 8000 });
    await page.fill('input[type="email"]', email);
    await page.fill('input[type="password"]', pass);
    await page.click('button[type="submit"]');
    await page.waitForTimeout(2000);
  }

  console.log('1. Capturing Student Workspace Compact Footer (Desktop 1200px - AR)...');
  {
    const context = await browser.newContext({ viewport: { width: 1200, height: 900 } });
    const page = await context.newPage();
    await login(page, 'student@tka.test');
    await page.goto('http://127.0.0.1:5173/ar/student');
    await page.waitForSelector('.home-footer-frame--compact', { timeout: 8000 });
    
    // Scroll to footer and capture element
    const footer = page.locator('.home-footer-frame--compact');
    await footer.scrollIntoViewIfNeeded();
    await footer.screenshot({ path: path.join(SCREENSHOT_DIR, '01-student-desktop-ar-footer.png') });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '01-student-desktop-ar-full.png') });
    console.log('✓ Desktop AR captured');
    await context.close();
  }

  console.log('2. Capturing Student Workspace Compact Footer (Desktop 1200px - EN)...');
  {
    const context = await browser.newContext({ viewport: { width: 1200, height: 900 } });
    const page = await context.newPage();
    await login(page, 'student@tka.test');
    await page.goto('http://127.0.0.1:5173/en/student');
    await page.waitForSelector('.home-footer-frame--compact', { timeout: 8000 });
    
    const footer = page.locator('.home-footer-frame--compact');
    await footer.scrollIntoViewIfNeeded();
    await footer.screenshot({ path: path.join(SCREENSHOT_DIR, '02-student-desktop-en-footer.png') });
    console.log('✓ Desktop EN captured');
    await context.close();
  }

  console.log('3. Capturing Student Workspace Compact Footer (Tablet 768px - AR)...');
  {
    const context = await browser.newContext({ viewport: { width: 768, height: 1024 } });
    const page = await context.newPage();
    await login(page, 'student@tka.test');
    await page.goto('http://127.0.0.1:5173/ar/student');
    await page.waitForSelector('.home-footer-frame--compact', { timeout: 8000 });
    
    const footer = page.locator('.home-footer-frame--compact');
    await footer.scrollIntoViewIfNeeded();
    await footer.screenshot({ path: path.join(SCREENSHOT_DIR, '03-student-tablet-ar-footer.png') });
    console.log('✓ Tablet AR captured');
    await context.close();
  }

  console.log('4. Capturing Student Workspace Compact Footer (Mobile 375px - AR)...');
  {
    const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
    const page = await context.newPage();
    await login(page, 'student@tka.test');
    await page.goto('http://127.0.0.1:5173/ar/student');
    await page.waitForSelector('.home-footer-frame--compact', { timeout: 8000 });
    
    const footer = page.locator('.home-footer-frame--compact');
    await footer.scrollIntoViewIfNeeded();
    await footer.screenshot({ path: path.join(SCREENSHOT_DIR, '04-student-mobile-ar-footer.png') });
    console.log('✓ Mobile AR captured');
    await context.close();
  }

  console.log('5. Capturing Public Page Full Footer (/ar/about) to verify contrast...');
  {
    const context = await browser.newContext({ viewport: { width: 1200, height: 900 } });
    const page = await context.newPage();
    await page.goto('http://127.0.0.1:5173/ar/about');
    await page.waitForSelector('.home-footer-frame', { timeout: 8000 });
    
    const footer = page.locator('.home-footer-frame');
    await footer.scrollIntoViewIfNeeded();
    await footer.screenshot({ path: path.join(SCREENSHOT_DIR, '05-public-about-full-footer.png') });
    console.log('✓ Public About full footer captured');
    await context.close();
  }

  await browser.close();
  console.log('All footer visual proof screenshots captured successfully!');
}

main().catch((err) => {
  console.error('Failed to capture screenshots:', err);
  process.exit(1);
});
