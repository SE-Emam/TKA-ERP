import { chromium } from 'playwright';
import { spawn, ChildProcess } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

const SCREENSHOT_DIR = path.resolve('.tmp/screenshots');

// Security review 2026-12-14, finding A4: the shared synthetic test password
// is not stored in the repository. Supply it through TKA_TEST_PASSWORD.
const TEST_PASSWORD = process.env.TKA_TEST_PASSWORD ?? '';

async function waitForServer(url: string, maxRetries = 30): Promise<boolean> {
  for (let i = 0; i < maxRetries; i++) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status === 404) return true;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  return false;
}

async function run() {
  if (!TEST_PASSWORD) {
    console.error('TKA_TEST_PASSWORD must be set for the synthetic test accounts; it is not stored in the repository.');
    process.exit(2);
  }
  if (!fs.existsSync(SCREENSHOT_DIR)) {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  }

  // Start vite preview on port 4173
  const server: ChildProcess = spawn('npx', ['vite', 'preview', '--port', '4173'], {
    stdio: 'pipe',
    env: { ...process.env, PATH: `/Users/emamabdullaziz/.nvm/versions/node/v26.7.0/bin:${process.env.PATH}` },
  });

  const isUp = await waitForServer('http://127.0.0.1:4173');
  if (!isUp) {
    console.error('❌ Failed to start vite preview server on port 4173');
    server.kill();
    process.exit(1);
  }

  console.log('✓ Vite preview server is ready on http://127.0.0.1:4173');

  const browser = await chromium.launch({ headless: true });

  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      locale: 'ar-EG',
    });
    const page = await context.newPage();

    // Single login
    console.log('Authenticating as student@tka.test...');
    await page.goto('http://127.0.0.1:4173/login');
    await page.waitForSelector('input[type="email"]', { timeout: 10000 });
    await page.fill('input[type="email"]', 'student@tka.test');
    await page.fill('input[type="password"]', TEST_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForTimeout(2500);

    await page.goto('http://127.0.0.1:4173/student');
    await page.waitForSelector('.student-profile-dashboard', { timeout: 10000 });
    await page.waitForTimeout(1000);

    // -------------------------------------------------------------
    // 1. DESKTOP TEST (1280x800)
    // -------------------------------------------------------------
    console.log('\n--- 1. Testing Desktop Viewport (1280x800) ---');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForTimeout(400);

    const desktopHeaderActions = page.locator('#header-mobile-actions');
    const desktopHeaderVisible = await desktopHeaderActions.isVisible();
    console.log(`Desktop: #header-mobile-actions isVisible = ${desktopHeaderVisible} (expected false)`);
    if (desktopHeaderVisible) throw new Error('Desktop: #header-mobile-actions should NOT be visible');

    const desktopHeroUtilBar = page.locator('.sp-hero-utility .sp-hero-util-bar');
    const desktopHeroVisible = await desktopHeroUtilBar.isVisible();
    console.log(`Desktop: hero .sp-hero-util-bar isVisible = ${desktopHeroVisible} (expected true)`);
    if (!desktopHeroVisible) throw new Error('Desktop: hero utility bar should be visible');

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'desktop-01-hero-utility.png'),
    });

    // -------------------------------------------------------------
    // 2. TABLET TEST (768x1024)
    // -------------------------------------------------------------
    console.log('\n--- 2. Testing Tablet Viewport (768x1024) ---');
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(500);

    const tabletHeaderActions = page.locator('#header-mobile-actions');
    const tabletVisibleInHeader = await tabletHeaderActions.isVisible();
    console.log(`Tablet: #header-mobile-actions isVisible = ${tabletVisibleInHeader}`);
    if (!tabletVisibleInHeader) throw new Error('Tablet: #header-mobile-actions should be visible');

    const tabletMenuToggle = page.locator('.menu-toggle');
    const tabletMenuToggleVisible = await tabletMenuToggle.isVisible();
    console.log(`Tablet: .menu-toggle (hamburger) isVisible = ${tabletMenuToggleVisible}`);
    if (!tabletMenuToggleVisible) throw new Error('Tablet: .menu-toggle should be visible');

    const tabletHeroUtilBar = page.locator('.sp-hero-utility .sp-hero-util-bar');
    const tabletHeroUtilVisible = await tabletHeroUtilBar.isVisible();
    console.log(`Tablet: hero .sp-hero-util-bar isVisible = ${tabletHeroUtilVisible} (expected false)`);
    if (tabletHeroUtilVisible) throw new Error('Hero utility bar should be hidden in tablet viewport');

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'tablet-01-header-actions.png'),
    });

    // Test Bell in Tablet
    console.log('Tablet: Clicking Bell button in header...');
    const tabletBellBtn = tabletHeaderActions.locator('.header-mobile-btn').first();
    await tabletBellBtn.click();
    await page.waitForTimeout(600);

    const tabletNotifDropdown = page.locator('.header-notifications-dropdown');
    const tabletNotifVisible = await tabletNotifDropdown.isVisible();
    console.log(`Tablet: Notifications dropdown isVisible = ${tabletNotifVisible}`);
    if (!tabletNotifVisible) throw new Error('Tablet: notifications dropdown should open on bell click');

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'tablet-02-notifications-open.png'),
    });

    // Close notifications via X
    await tabletNotifDropdown.locator('.sp-modal-close').click();
    await page.waitForTimeout(400);

    // Test Settings in Tablet
    console.log('Tablet: Clicking Settings button in header...');
    const tabletSettingsBtn = tabletHeaderActions.locator('.header-mobile-btn').nth(1);
    await tabletSettingsBtn.click();
    await page.waitForTimeout(600);

    const tabletSettingsModal = page.locator('.sp-modal-panel');
    const tabletSettingsVisible = await tabletSettingsModal.isVisible();
    console.log(`Tablet: SettingsModal isVisible = ${tabletSettingsVisible}`);
    if (!tabletSettingsVisible) throw new Error('Tablet: SettingsModal should open on gear click');

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'tablet-03-settings-modal.png'),
    });

    // Close settings modal
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);

    // -------------------------------------------------------------
    // 3. MOBILE TEST (375x812)
    // -------------------------------------------------------------
    console.log('\n--- 3. Testing Mobile Viewport (375x812) ---');
    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(500);

    const mobileHeaderActions = page.locator('#header-mobile-actions');
    const isVisibleInHeader = await mobileHeaderActions.isVisible();
    console.log(`Mobile: #header-mobile-actions isVisible = ${isVisibleInHeader}`);
    if (!isVisibleInHeader) throw new Error('Mobile: #header-mobile-actions should be visible');

    const headerButtons = mobileHeaderActions.locator('.header-mobile-btn');
    const btnCount = await headerButtons.count();
    console.log(`Mobile: header-mobile-btn count = ${btnCount} (expected 2: bell & gear)`);
    if (btnCount !== 2) throw new Error(`Expected 2 buttons in mobile header actions, found ${btnCount}`);

    const heroUtilBar = page.locator('.sp-hero-utility .sp-hero-util-bar');
    const heroUtilVisible = await heroUtilBar.isVisible();
    console.log(`Mobile: hero .sp-hero-util-bar isVisible = ${heroUtilVisible} (expected false)`);
    if (heroUtilVisible) throw new Error('Hero utility bar should be hidden in mobile viewport');

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'mobile-01-header-actions.png'),
    });

    // Click Bell in Mobile
    console.log('Mobile: Clicking Bell button in header...');
    const bellBtn = headerButtons.first();
    await bellBtn.click();
    await page.waitForTimeout(600);

    const mobileNotifDropdown = page.locator('.header-notifications-dropdown');
    const notifDropdownVisible = await mobileNotifDropdown.isVisible();
    console.log(`Mobile: Notifications dropdown isVisible = ${notifDropdownVisible}`);
    if (!notifDropdownVisible) throw new Error('Mobile: notifications dropdown should be visible when bell is clicked');

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'mobile-02-notifications-open.png'),
    });

    // Close notifications
    await mobileNotifDropdown.locator('.sp-modal-close').click();
    await page.waitForTimeout(400);

    // Click Settings in Mobile
    console.log('Mobile: Clicking Gear/Settings button in header...');
    const settingsBtn = headerButtons.nth(1);
    await settingsBtn.click();
    await page.waitForTimeout(600);

    const settingsModal = page.locator('.sp-modal-panel');
    const settingsVisible = await settingsModal.isVisible();
    console.log(`Mobile: SettingsModal isVisible = ${settingsVisible}`);
    if (!settingsVisible) throw new Error('Mobile: SettingsModal should be visible when gear is clicked');

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'mobile-03-settings-modal.png'),
    });

    // Close settings modal
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);

    await context.close();

    // -------------------------------------------------------------
    // 4. PUBLIC HOME TEST (Mobile 375x812)
    // -------------------------------------------------------------
    console.log('\n--- 4. Testing Public Home Page on Mobile (375x812) ---');
    const publicContext = await browser.newContext({
      viewport: { width: 375, height: 812 },
      locale: 'ar-EG',
    });
    const publicPage = await publicContext.newPage();
    await publicPage.goto('http://127.0.0.1:4173/');
    await publicPage.waitForSelector('.hero', { timeout: 10000 });

    const publicHeaderActions = publicPage.locator('#header-mobile-actions');
    const publicHeaderVisible = await publicHeaderActions.isVisible();
    console.log(`Public Mobile: #header-mobile-actions isVisible = ${publicHeaderVisible} (expected false because empty)`);
    if (publicHeaderVisible) throw new Error('Public Mobile: #header-mobile-actions should not be visible when empty');

    const publicMenuToggle = publicPage.locator('.menu-toggle');
    const publicMenuToggleVisible = await publicMenuToggle.isVisible();
    console.log(`Public Mobile: .menu-toggle isVisible = ${publicMenuToggleVisible} (expected true)`);
    if (!publicMenuToggleVisible) throw new Error('Public Mobile: .menu-toggle should be visible');

    await publicPage.screenshot({
      path: path.join(SCREENSHOT_DIR, 'public-mobile-header.png'),
    });

    await publicContext.close();

    console.log('\n🎉 ALL VIEWPORT AND FUNCTIONAL CHECKS PASSED PERFECTLY!');
  } finally {
    await browser.close();
    server.kill();
  }
}

run().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
