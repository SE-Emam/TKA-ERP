import { chromium } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';

const SCREENSHOT_DIR = path.resolve('.tmp/screenshots');

async function main() {
  if (!fs.existsSync(SCREENSHOT_DIR)) {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  }

  const browser = await chromium.launch({ headless: true });

  async function createAuthenticatedPage(email: string, pass: string = 'TkaAdmin2026!') {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      locale: 'ar-EG',
    });
    const page = await context.newPage();
    await page.goto('http://127.0.0.1:4173/login');
    await page.waitForSelector('input[type="email"]', { timeout: 8000 });
    await page.fill('input[type="email"]', email);
    await page.fill('input[type="password"]', pass);
    await page.click('button[type="submit"]');
    await page.waitForTimeout(2000);
    return { context, page };
  }

  console.log('1. Testing Student Workspace...');
  {
    const { context, page } = await createAuthenticatedPage('student@tka.test');
    await page.goto('http://127.0.0.1:4173/student');
    await page.waitForSelector('.student-profile-dashboard', { timeout: 8000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '01-student-editorial-profile.png'), fullPage: true });
    console.log('✓ Student screenshot saved');
    await context.close();
  }

  console.log('2. Testing Guardian Workspace...');
  {
    const { context, page } = await createAuthenticatedPage('guardian@tka.test');
    await page.goto('http://127.0.0.1:4173/guardian');
    await page.waitForSelector('.guardian-workspace-view', { timeout: 8000 });
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02-guardian-overview.png'), fullPage: true });

    // Switch to financial statement tab
    const tabs = await page.$$('.guardian-workspace-view .sp-tab-button');
    if (tabs.length >= 2) {
      await tabs[1].click();
      await page.waitForTimeout(1000);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '03-guardian-financial-statement.png'), fullPage: true });
    }
    // Switch to attendance & excuse tab
    if (tabs.length >= 3) {
      await tabs[2].click();
      await page.waitForTimeout(1000);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04-guardian-attendance-excuse.png'), fullPage: true });
    }
    console.log('✓ Guardian screenshots saved');
    await context.close();
  }

  console.log('3. Testing Supervisor Workspace...');
  {
    const { context, page } = await createAuthenticatedPage('supervisor@tka.test');
    await page.goto('http://127.0.0.1:4173/supervisor');
    await page.waitForSelector('.supervisor-operations-desk', { timeout: 8000 });
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '05-supervisor-desk-admissions.png'), fullPage: true });

    const supTabs = await page.$$('.supervisor-operations-desk .sp-tab-button');
    if (supTabs.length >= 2) {
      await supTabs[1].click();
      await page.waitForTimeout(1000);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '06-supervisor-attendance-audit.png'), fullPage: true });
    }
    if (supTabs.length >= 3) {
      await supTabs[2].click();
      await page.waitForTimeout(1000);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '07-supervisor-group-capacity.png'), fullPage: true });
    }
    console.log('✓ Supervisor screenshots saved');
    await context.close();
  }

  console.log('4. Testing Trainer Workspace...');
  {
    const { context, page } = await createAuthenticatedPage('trainer@tka.test');
    await page.goto('http://127.0.0.1:4173/trainer/lessons');
    await page.waitForSelector('.admin-table-scroll', { timeout: 8000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '08-trainer-lessons.png'), fullPage: true });

    await page.goto('http://127.0.0.1:4173/trainer/attendance');
    await page.waitForSelector('.admin-table-scroll', { timeout: 8000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '09-trainer-attendance-roster.png'), fullPage: true });

    await page.goto('http://127.0.0.1:4173/trainer/assessments');
    await page.waitForSelector('.admin-info-card', { timeout: 8000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '10-trainer-assessment-sheet.png'), fullPage: true });
    console.log('✓ Trainer screenshots saved');
    await context.close();
  }

  console.log('5. Testing Admin Workspace...');
  {
    const { context, page } = await createAuthenticatedPage('admin@tka.test');
    await page.goto('http://127.0.0.1:4173/admin');
    await page.waitForSelector('.admin-stats', { timeout: 8000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '11-admin-overview-metrics.png'), fullPage: true });

    await page.goto('http://127.0.0.1:4173/admin/operations');
    await page.waitForSelector('.admin-table-card', { timeout: 8000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '12-admin-audit-events.png'), fullPage: true });
    console.log('✓ Admin screenshots saved');
    await context.close();
  }

  await browser.close();
  console.log('\n====================================================');
  console.log('All 12 workspace screenshots captured successfully!');
  console.log('Location:', SCREENSHOT_DIR);
  console.log('====================================================');
}

main().catch((err) => {
  console.error('Screenshot capture failed:', err);
  process.exit(1);
});
