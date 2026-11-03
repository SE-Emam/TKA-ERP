const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const EVIDENCE_DIR = path.resolve(__dirname);
const BASE_URL = 'http://127.0.0.1:4179';

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status === 404 || res.status === 200) return true;
    } catch (e) {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Server at ${url} did not become ready within ${timeoutMs}ms`);
}

async function run() {
  console.log('====================================================');
  console.log('Order 28 / WP-3 Verification & Evidence Capture');
  console.log('Unified Tokens, Buttons, Badges, and Tables Suite');
  console.log('====================================================');

  if (!fs.existsSync(EVIDENCE_DIR)) {
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  }

  console.log('[1/6] Launching Vite preview server on port 4179...');
  const previewProcess = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', '4179', '--strictPort'], {
    cwd: path.resolve(__dirname, '../../..'),
    env: { ...process.env, PATH: `/Users/emamabdullaziz/.nvm/versions/node/v24.15.0/bin:${process.env.PATH}` },
    stdio: 'pipe',
  });

  previewProcess.stdout.on('data', (d) => {
    const msg = d.toString();
    if (msg.includes('Local:')) console.log('  Vite preview ready:', msg.trim());
  });
  previewProcess.stderr.on('data', (d) => {
    console.error('  Vite stderr:', d.toString().trim());
  });

  let browser;
  try {
    await waitForServer(BASE_URL, 15000);
    console.log('[2/6] Preview server responsive at', BASE_URL);

    browser = await chromium.launch({ headless: true });

    // -------------------------------------------------------------
    // Persona 1: Admin Context (1440x900)
    // -------------------------------------------------------------
    const adminContext = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'ar-EG',
    });
    const adminPage = await adminContext.newPage();
    adminPage.on('pageerror', (err) => console.error('[admin-pageerror]', err));

    console.log('[3/6] Authenticating as admin@tka.test to audit Admin workspace...');
    await adminPage.goto(`${BASE_URL}/login`);
    await adminPage.waitForSelector('form.panel-form');
    await adminPage.fill('input[type="email"]', 'admin@tka.test');
    await adminPage.fill('input[type="password"]', 'TkaAdmin2026!');
    await adminPage.click('button[type="submit"]');

    await adminPage.waitForURL((url) => url.pathname.includes('/admin'), { timeout: 10000 });
    console.log('  Signed in as Admin. Current URL:', adminPage.url());

    // Audit Admin Users Table & Badges
    await adminPage.goto(`${BASE_URL}/admin/users`);
    await adminPage.waitForSelector('.admin-table', { timeout: 10000 });
    await adminPage.waitForTimeout(1000);

    const usersBadgeStats = await adminPage.evaluate(() => {
      const badges = Array.from(document.querySelectorAll('.badge, .badge-warn, .badge-blue, .badge-success, .badge-neutral'));
      const buttons = Array.from(document.querySelectorAll('.btn'));
      return {
        badgeCount: badges.length,
        badgeClasses: badges.map((b) => b.className),
        btnCount: buttons.length,
        btnHeights: buttons.map((b) => window.getComputedStyle(b).minHeight || window.getComputedStyle(b).height),
      };
    });
    console.log('  Admin Users Table audit:', usersBadgeStats);
    await adminPage.screenshot({ path: path.join(EVIDENCE_DIR, '01-admin-users-table-badges-buttons--desktop.png') });

    // Open User Modal to inspect modal buttons
    const firstManageBtn = await adminPage.$('.admin-table tbody tr button.btn');
    if (firstManageBtn) {
      await firstManageBtn.click();
      await adminPage.waitForSelector('.admin-modal-card', { timeout: 5000 });
      await adminPage.waitForTimeout(500);
      await adminPage.screenshot({ path: path.join(EVIDENCE_DIR, '02-admin-user-modal-badges-buttons--desktop.png') });
      const closeBtn = await adminPage.$('.admin-modal-card button.btn-secondary');
      if (closeBtn) await closeBtn.click();
      await adminPage.waitForTimeout(300);
    }

    // Audit Admin Courses Table
    await adminPage.goto(`${BASE_URL}/admin/courses`);
    await adminPage.waitForSelector('.admin-table', { timeout: 10000 });
    await adminPage.waitForTimeout(800);
    await adminPage.screenshot({ path: path.join(EVIDENCE_DIR, '03-admin-courses-table-badges--desktop.png') });

    // Audit Admin Groups Table & Scheduling Buttons
    await adminPage.goto(`${BASE_URL}/admin/groups`);
    await adminPage.waitForSelector('.admin-table', { timeout: 10000 });
    await adminPage.waitForTimeout(800);
    await adminPage.screenshot({ path: path.join(EVIDENCE_DIR, '04-admin-groups-table-buttons--desktop.png') });

    // Audit Admin Admissions Table, Decision Buttons & Status Badges
    await adminPage.goto(`${BASE_URL}/admin/admissions`);
    await adminPage.waitForSelector('.admin-table', { timeout: 10000 });
    await adminPage.waitForTimeout(800);
    await adminPage.screenshot({ path: path.join(EVIDENCE_DIR, '04b-admin-admissions-badges-buttons--desktop.png') });

    await adminContext.close();

    // -------------------------------------------------------------
    // Persona 2: Student Context (1440x900)
    // -------------------------------------------------------------
    console.log('[4/6] Authenticating as student@tka.test to audit Student workspace...');
    const studentContext = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'ar-EG',
    });
    const studentPage = await studentContext.newPage();
    studentPage.on('pageerror', (err) => console.error('[student-pageerror]', err));

    await studentPage.goto(`${BASE_URL}/login`);
    await studentPage.waitForSelector('form.panel-form');
    await studentPage.fill('input[type="email"]', 'student@tka.test');
    await studentPage.fill('input[type="password"]', 'TkaAdmin2026!');
    await studentPage.click('button[type="submit"]');

    await studentPage.waitForURL((url) => url.pathname.includes('/student'), { timeout: 10000 });
    console.log('  Signed in as Student. Current URL:', studentPage.url());

    // Wait for student profile dashboard
    await studentPage.waitForSelector('.sp-profile-card', { timeout: 10000 });
    await studentPage.waitForTimeout(1000);

    const studentElementAudit = await studentPage.evaluate(() => {
      const badges = Array.from(document.querySelectorAll('.badge, .sp-badge'));
      const buttons = Array.from(document.querySelectorAll('.sp-btn-live, .sp-btn-whatsapp, .sp-btn-support, .btn'));
      return {
        badgeCount: badges.length,
        buttonStats: buttons.map((b) => ({
          tag: b.tagName,
          classes: b.className,
          computedHeight: window.getComputedStyle(b).minHeight || window.getComputedStyle(b).height,
          computedRadius: window.getComputedStyle(b).borderRadius,
        })),
      };
    });
    console.log('  Student Dashboard element audit:', studentElementAudit);
    await studentPage.screenshot({ path: path.join(EVIDENCE_DIR, '05-student-profile-badges-buttons--desktop.png') });

    // Switch to Assessments tab in Student Dashboard
    const assessmentTabBtn = await studentPage.$('button[role="tab"]:has-text("التقييمات والنتائج"), button:has-text("التقييمات والنتائج")');
    if (assessmentTabBtn) {
      await assessmentTabBtn.click();
      await studentPage.waitForTimeout(600);
      await studentPage.screenshot({ path: path.join(EVIDENCE_DIR, '06-student-assessments-badges--desktop.png') });
    }

    await studentContext.close();

    // -------------------------------------------------------------
    // Persona 3: Public Pages (Admissions & Certificate)
    // -------------------------------------------------------------
    console.log('[5/6] Auditing Admissions and Certificate lookup pages...');
    const publicContext = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'ar-EG',
    });
    const publicPage = await publicContext.newPage();
    publicPage.on('pageerror', (err) => console.error('[public-pageerror]', err));

    // Mock certificate lookup RPC for verification of the accredited certificate card UI
    await publicPage.route('**/rest/v1/rpc/public_certificate_lookup', (route) => {
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            certificate_number: 'TKA-2026-9901',
            student_name: 'أحمد محمود التميمي',
            course_name: 'علوم الحاسب والذكاء الاصطناعي',
            issued_at: '2026-10-15T12:00:00Z',
            is_valid: true,
          },
        ]),
      });
    });

    await publicPage.goto(`${BASE_URL}/admissions`);
    await publicPage.waitForSelector('form.panel-form', { timeout: 10000 });
    await publicPage.waitForTimeout(800);
    await publicPage.screenshot({ path: path.join(EVIDENCE_DIR, '07-admissions-form-action-button--desktop.png') });

    // Certificate Lookup Page & Verified Badge
    await publicPage.goto(`${BASE_URL}/certificate`);
    await publicPage.waitForSelector('input[type="text"]', { timeout: 10000 });
    await publicPage.fill('input[type="text"]', 'TKA-2026-9901');
    await publicPage.click('button[type="submit"]');
    await publicPage.waitForSelector('.badge-success', { timeout: 10000 });
    await publicPage.waitForTimeout(500);
    await publicPage.screenshot({ path: path.join(EVIDENCE_DIR, '08-certificate-verified-badge--desktop.png') });

    await publicContext.close();

    // 5. Mobile Viewport (390x844) Audit
    console.log('[6/6] Auditing mobile responsiveness for unified components (390x844)...');
    const mobileContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      locale: 'ar-EG',
    });
    const mobilePage = await mobileContext.newPage();

    await mobilePage.route('**/rest/v1/rpc/public_certificate_lookup', (route) => {
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            certificate_number: 'TKA-2026-9901',
            student_name: 'أحمد محمود التميمي',
            course_name: 'علوم الحاسب والذكاء الاصطناعي',
            issued_at: '2026-10-15T12:00:00Z',
            is_valid: true,
          },
        ]),
      });
    });

    await mobilePage.goto(`${BASE_URL}/certificate`);
    await mobilePage.waitForSelector('input[type="text"]', { timeout: 10000 });
    await mobilePage.fill('input[type="text"]', 'TKA-2026-9901');
    await mobilePage.click('button[type="submit"]');
    await mobilePage.waitForSelector('.badge-success', { timeout: 10000 });
    await mobilePage.waitForTimeout(500);
    await mobilePage.screenshot({ path: path.join(EVIDENCE_DIR, '09-certificate-verified-badge--mobile.png') });

    await mobileContext.close();
    await browser.close();

    console.log('====================================================');
    console.log('✅ All WP-3 screenshots captured successfully in:');
    console.log('   .impeccable/evidence/28-wp3/');
    console.log('====================================================');
  } finally {
    if (browser) await browser.close().catch(() => {});
    previewProcess.kill('SIGTERM');
  }
}

run().catch((err) => {
  console.error('❌ Verification failed:', err);
  process.exit(1);
});
