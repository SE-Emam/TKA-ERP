const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { createClient } = require('@supabase/supabase-js');

const EVIDENCE_DIR = path.resolve(__dirname);
const BASE_URL = 'http://127.0.0.1:4179';
const SUPABASE_URL = 'https://kkxqomcxiwbtswltcsdw.supabase.co';

// Load anon key from .env.local
const envFile = fs.readFileSync(path.resolve(__dirname, '../../../.env.local'), 'utf8');
const env = envFile.split('\n').reduce((acc, line) => {
  const [k, ...rest] = line.split('=');
  if (k && rest.length) acc[k.trim()] = rest.join('=').trim();
  return acc;
}, {});
const ANON_KEY = env.VITE_SUPABASE_ANON_KEY;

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
  console.log('Order 28 / WP-1 Verification & Acceptance Suite');
  console.log('====================================================');

  // 1. Start vite preview server
  console.log('[1/5] Starting Vite preview server on port 4179...');
  const previewProcess = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', '4179', '--strictPort'], {
    cwd: path.resolve(__dirname, '../../..'),
    env: { ...process.env, PATH: `${process.env.HOME}/.nvm/versions/node/v24.15.0/bin:${process.env.PATH}` },
    stdio: 'pipe',
  });

  previewProcess.stdout.on('data', (d) => process.stdout.write(`[vite-preview] ${d}`));
  previewProcess.stderr.on('data', (d) => process.stderr.write(`[vite-preview-err] ${d}`));

  let browser;
  let serverStopped = false;
  function stopServer() {
    if (!serverStopped && previewProcess && !previewProcess.killed) {
      serverStopped = true;
      previewProcess.kill('SIGTERM');
      console.log('Preview server stopped.');
    }
  }

  process.on('exit', stopServer);
  process.on('SIGINT', () => { stopServer(); process.exit(1); });

  try {
    await waitForServer(BASE_URL);
    console.log('Preview server is up and responding at', BASE_URL);

    // 2. Launch Playwright
    console.log('[2/5] Launching Playwright Chromium (1440x900)...');
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'ar-EG',
    });
    const page = await context.newPage();

    page.on('console', (msg) => console.log(`[browser-console:${msg.type()}]`, msg.text()));
    page.on('pageerror', (err) => console.error('[browser-pageerror]', err));

    let dialogDetected = null;
    page.on('dialog', async (dialog) => {
      dialogDetected = { type: dialog.type(), message: dialog.message() };
      console.error(`🚨 UNEXPECTED DIALOG FIRED: [${dialog.type()}] ${dialog.message()}`);
      await dialog.dismiss();
    });

    // 3. Login as student to obtain authenticated session
    console.log('[3/5] Signing in as student@tka.test to establish authenticated session...');
    await page.goto(`${BASE_URL}/login`);
    await page.waitForSelector('form.panel-form');
    await page.fill('input[type="email"]', 'student@tka.test');
    await page.fill('input[type="password"]', 'TkaAdmin2026!');
    await page.click('button[type="submit"]');

    // Wait for redirect to student workspace after successful login
    await page.waitForURL((url) => url.pathname.includes('/student'), { timeout: 10000 });
    console.log('Login successful! Current workspace URL:', page.url());

    // 4. Navigate to Admissions Page
    console.log('[4/5] Navigating to /admissions and testing real insert...');
    await page.goto(`${BASE_URL}/admissions`);
    await page.waitForSelector('form.panel-form');

    // Wait for course options to populate from live Supabase courses table
    await page.waitForFunction(() => {
      const select = document.querySelector('select[name="program"]');
      return select && select.options.length > 1;
    }, { timeout: 10000 });

    const courseOptions = await page.evaluate(() => {
      const select = document.querySelector('select[name="program"]');
      return Array.from(select.options).map((o) => ({ value: o.value, text: o.text }));
    });
    console.log('Available course options in DOM:', courseOptions);

    const validOption = courseOptions.find((o) => o.value && o.value.length > 10);
    if (!validOption) {
      throw new Error('No valid course option loaded into the dropdown!');
    }
    console.log(`Selecting course: "${validOption.text}" (ID: ${validOption.value})`);
    await page.selectOption('select[name="program"]', validOption.value);

    const randomSuffix = Math.floor(Math.random() * 90000 + 10000);
    const applicantName = `طالب تجريبي كيو-${randomSuffix}`;
    const applicantEmail = `applicant.${randomSuffix}@tka.test`;

    await page.fill('input[name="student-name"]', applicantName);
    await page.fill('input[name="email"]', applicantEmail);

    // Capture BEFORE screenshot
    const beforeScreenshotPath = path.join(EVIDENCE_DIR, 'admissions--before.png');
    await page.screenshot({ path: beforeScreenshotPath, fullPage: true });
    console.log('📸 Captured BEFORE screenshot:', beforeScreenshotPath);

    // Submit the form
    console.log('Clicking "Submit Application" button...');
    await page.click('button[type="submit"]');

    // Wait for the StatusPanel to render in DOM
    const statusPanelSelector = '[role="status"], [role="alert"]';
    await page.waitForSelector(statusPanelSelector, { timeout: 15000 });

    const resultRole = await page.getAttribute(statusPanelSelector, 'role');
    const resultText = await page.innerText(statusPanelSelector);
    console.log(`Status element appeared with role="${resultRole}":\n"${resultText}"`);

    if (resultRole !== 'status') {
      throw new Error(`Expected role="status" (success), but received role="${resultRole}": ${resultText}`);
    }

    // Capture AFTER screenshot
    const afterScreenshotPath = path.join(EVIDENCE_DIR, 'admissions--after.png');
    await page.screenshot({ path: afterScreenshotPath, fullPage: true });
    console.log('📸 Captured AFTER screenshot:', afterScreenshotPath);

    // Verify submit button is disabled
    const isSubmitDisabled = await page.isDisabled('button[type="submit"]');
    console.log('Submit button is disabled after submission:', isSubmitDisabled);
    if (!isSubmitDisabled) {
      throw new Error('Expected submit button to be disabled after successful submission to prevent duplicates.');
    }

    // Assert zero alert dialogs
    if (dialogDetected) {
      throw new Error(`GATE FAILED: Dialog was triggered during submission: ${JSON.stringify(dialogDetected)}`);
    }
    console.log('✅ ZERO dialogs detected (no alert() / confirm()).');

    await browser.close();
    browser = null;
  } finally {
    if (browser) await browser.close();
    stopServer();
  }

  // 5. Verify database row via Admin Client
  console.log('[5/5] Querying Supabase admissions table via admin client to prove row insertion...');
  const adminClient = createClient(SUPABASE_URL, ANON_KEY);
  const { data: adminAuth, error: authErr } = await adminClient.auth.signInWithPassword({
    email: 'admin@tka.test',
    password: 'TkaAdmin2026!',
  });
  if (authErr) throw new Error(`Admin login failed: ${authErr.message}`);

  const { data: latestAdmissions, error: admErr } = await adminClient
    .from('admissions')
    .select('id, kind, course_id, status, applicant_user_id, submitted_by, created_at')
    .eq('applicant_user_id', 'aaaaaaaa-0000-0000-0000-000000000004')
    .order('created_at', { ascending: false })
    .limit(1);

  if (admErr) throw new Error(`Admin admissions query failed: ${admErr.message}`);
  if (!latestAdmissions || latestAdmissions.length === 0) {
    throw new Error('No admission row found in Supabase for student applicant!');
  }

  const latestRow = latestAdmissions[0];
  console.log('Latest admission record in Supabase:');
  console.log(JSON.stringify(latestRow, null, 2));

  // Assertions on the server record
  if (latestRow.kind !== 'student_course') {
    throw new Error(`Expected kind='student_course', got '${latestRow.kind}'`);
  }
  if (latestRow.status !== 'pending') {
    throw new Error(`Expected status='pending', got '${latestRow.status}'`);
  }
  const rowAgeSeconds = (Date.now() - new Date(latestRow.created_at).getTime()) / 1000;
  console.log(`Row creation age: ${rowAgeSeconds.toFixed(1)} seconds ago.`);
  if (rowAgeSeconds > 60) {
    throw new Error(`Admission row is too old (${rowAgeSeconds}s ago); did not originate from this test run!`);
  }

  console.log('====================================================');
  console.log('WP-1 ACCEPTANCE VERIFICATION: ALL GATES PASSED! ✅');
  console.log('====================================================');
}

run().catch((err) => {
  console.error('❌ VERIFICATION SUITE FAILED:', err);
  process.exit(1);
});
