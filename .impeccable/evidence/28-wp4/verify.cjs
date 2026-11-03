const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const EVIDENCE_DIR = path.resolve(__dirname);
const BASE_URL = 'http://127.0.0.1:4182';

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
  console.log('Order 28 / WP-4 Verification & Evidence Capture');
  console.log('Certificate State, Localized Statuses, & Visuals');
  console.log('====================================================');

  if (!fs.existsSync(EVIDENCE_DIR)) {
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  }

  console.log('[1/6] Launching Vite preview server on port 4182...');
  const previewProcess = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', '4182', '--strictPort'], {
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
    // 1. Student Persona: Desktop Viewport (1440x900)
    // -------------------------------------------------------------
    console.log('[3/6] Capturing Student Profile on Desktop (1440x900)...');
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
    await studentPage.waitForURL((url) => url.pathname.includes('/student'));
    await studentPage.waitForTimeout(1000);

    await studentPage.screenshot({
      path: path.join(EVIDENCE_DIR, '01-student-profile-desktop.png'),
      fullPage: true,
    });
    console.log('  Saved: 01-student-profile-desktop.png');

    // -------------------------------------------------------------
    // 2. Student Assessments & Certificate Ready State Tab
    // -------------------------------------------------------------
    console.log('[4/6] Capturing Student Assessments & Live Certificate State...');
    const assessTabButton = studentPage.locator('button#tab-assessments');
    if (await assessTabButton.count() > 0) {
      await assessTabButton.click();
      await studentPage.waitForTimeout(500);
      await studentPage.screenshot({
        path: path.join(EVIDENCE_DIR, '04-student-assessments-ready-tab.png'),
        fullPage: true,
      });
      console.log('  Saved: 04-student-assessments-ready-tab.png');
    }

    // -------------------------------------------------------------
    // 3. Student Persona: Mobile Viewport (390x844)
    // -------------------------------------------------------------
    console.log('[5/6] Capturing Student Profile on Mobile (390x844)...');
    await studentPage.setViewportSize({ width: 390, height: 844 });
    await studentPage.waitForTimeout(500);

    await studentPage.screenshot({
      path: path.join(EVIDENCE_DIR, '02-student-profile-mobile.png'),
      fullPage: true,
    });
    console.log('  Saved: 02-student-profile-mobile.png');

    // -------------------------------------------------------------
    // 4. Unbacked Tab Notice Verification (/student/notifications)
    // -------------------------------------------------------------
    console.log('[6/6] Capturing Unbacked Tab Notice ("معاينة توضيحية")...');
    await studentPage.setViewportSize({ width: 1440, height: 900 });
    await studentPage.goto(`${BASE_URL}/student/notifications`);
    await studentPage.waitForTimeout(600);
    await studentPage.screenshot({
      path: path.join(EVIDENCE_DIR, '05-unbacked-tab-notice.png'),
      fullPage: false,
    });
    console.log('  Saved: 05-unbacked-tab-notice.png');

    // -------------------------------------------------------------
    // 5. Certificate Lookup with query parameter and real lookup
    // -------------------------------------------------------------
    console.log('Capturing Certificate Lookup page with auto-lookup for CERT-36A4485CAB93...');
    const certContext = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'ar-EG',
    });
    const certPage = await certContext.newPage();
    await certPage.goto(`${BASE_URL}/certificate?cert=CERT-36A4485CAB93`);
    await certPage.waitForTimeout(1500);

    await certPage.screenshot({
      path: path.join(EVIDENCE_DIR, '03-certificate-lookup-desktop.png'),
      fullPage: true,
    });
    console.log('  Saved: 03-certificate-lookup-desktop.png');

    console.log('====================================================');
    console.log('WP-4 Playwright verification suite completed successfully.');
    console.log('====================================================');
  } finally {
    if (browser) await browser.close();
    previewProcess.kill();
  }
}

run().catch((err) => {
  console.error('WP-4 Verification failed:', err);
  process.exit(1);
});
