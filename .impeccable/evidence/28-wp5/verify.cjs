/**
 * Order 28 / WP-5 — Verification & Evidence Capture (Playwright)
 * Scope: modal accessibility governance (Escape / focus trap / focus return),
 *        single <h1> per view, unified header element, /dashboard routing decision.
 *
 * Every check in this script is executed for real against a running build.
 * Results are printed and written to results.json in this directory.
 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const EVIDENCE_DIR = path.resolve(__dirname);
const BASE_URL = 'http://127.0.0.1:4185';
const NODE_BIN = '/Users/emamabdullaziz/.nvm/versions/node/v26.7.0/bin';
const PASSWORD = 'TkaAdmin2026!';

const results = [];
let shotIndex = 0;

function record(suite, name, status, detail) {
  results.push({ suite, name, status, detail });
  const icon = status === 'PASS' ? '✅' : status === 'SKIP' ? '⚠️ ' : '❌';
  console.log(`${icon} ${suite} → ${name} — ${status} — ${detail}`);
  if (status === 'FAIL') process.exitCode = 1;
}

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status === 404) return true;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Server at ${url} not ready within ${timeoutMs}ms`);
}

async function shot(page, name) {
  shotIndex += 1;
  const id = String(shotIndex).padStart(2, '0');
  const file = path.join(EVIDENCE_DIR, `${id}-${name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  console.log(`   📸 Saved: ${id}-${name}.png`);
  return file;
}

async function login(context, email) {
  const page = await context.newPage();
  await page.goto(`${BASE_URL}/login`);
  await page.waitForSelector('input[type="email"]');
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForTimeout(1200); // LoginPage navigates after 400ms
  return page;
}

async function countH1(page) {
  return page.evaluate(() => document.querySelectorAll('h1').length);
}

/**
 * Full accessibility test of a single modal:
 * open → focus inside → Tab trap → Escape close → focus back on opener.
 */
async function testModal(page, suite, name, openerSelector, dialogAriaLabel, screenshotName) {
  const openers = page.locator(`${openerSelector}:visible`);
  const openerCount = await openers.count();
  if (openerCount === 0) {
    await shot(page, screenshotName);
    record(suite, name, 'SKIP', `no opener button found on page (no data rows or action unavailable)`);
    return;
  }
  const opener = openers.first();
  await opener.scrollIntoViewIfNeeded();

  if (await opener.isDisabled()) {
    await shot(page, screenshotName);
    record(suite, name, 'SKIP', 'opener button disabled (no selectable data rows)');
    return;
  }

  // Snapshot the opener element to verify focus return later.
  const openerHandle = await opener.elementHandle();
  if (!openerHandle) {
    record(suite, name, 'SKIP', 'could not resolve opener element');
    return;
  }

  await opener.click();
  const dialog = page.locator(`[role="dialog"][aria-label="${dialogAriaLabel}"]`).first();
  try {
    await dialog.waitFor({ state: 'visible', timeout: 5000 });
  } catch {
    await page.keyboard.press('Escape');
    record(suite, name, 'FAIL', `dialog [aria-modal=true][aria-label="${dialogAriaLabel}"] did not appear`);
    return;
  }

  // The hook focuses the first focusable element inside the dialog on the next
  // animation frame — give React + rAF a beat before measuring focus.
  await page.waitForTimeout(300);
  const insideNow = await page.evaluate((sel) => {
    const d = document.querySelector(sel);
    const a = document.activeElement;
    return Boolean(d && a && d.contains(a));
  }, `[aria-label="${dialogAriaLabel}"]`);

  // Focus trap: Tab forward / reverse cycles stay inside the dialog.
  let escapedOut = false;
  for (const key of ['Tab', 'Tab', 'Shift+Tab']) {
    await page.keyboard.press(key);
    await page.waitForTimeout(120);
    escapedOut = await page.evaluate((sel) => {
      const d = document.querySelector(sel);
      const a = document.activeElement;
      return !d || !a || !d.contains(a);
    }, `[aria-label="${dialogAriaLabel}"]`);
    if (escapedOut) break;
  }

  await page.waitForTimeout(250);
  await shot(page, screenshotName);

  // Escape close.
  await page.keyboard.press('Escape');
  let closed = true;
  try {
    await dialog.waitFor({ state: 'hidden', timeout: 3000 });
  } catch {
    closed = false;
  }

  // Focus return to opener.
  const focusBack = closed
    ? await openerHandle.evaluate((el) => el === document.activeElement)
    : false;

  const ok = insideNow && !escapedOut && closed && focusBack;
  record(
    suite,
    name,
    ok ? 'PASS' : 'FAIL',
    `focusEntered=${insideNow}, trap=${!escapedOut}, escapeClosed=${closed}, focusReturnedToOpener=${focusBack}`
  );

  if (!closed) {
    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(300);
    await page.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {});
  }
}

async function run() {
  console.log('====================================================');
  console.log('Order 28 / WP-5 Verification & Evidence Capture');
  console.log('Modals accessibility · Single H1 · Header · /dashboard');
  console.log('====================================================');

  console.log('[1/5] Launching Vite preview server on port 4185...');
  const preview = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', '4185', '--strictPort'], {
    cwd: path.resolve(EVIDENCE_DIR, '../../..'),
    env: { ...process.env, PATH: `${NODE_BIN}:${process.env.PATH}` },
    stdio: 'pipe',
  });
  preview.stderr.on('data', (d) => console.error('  vite:', d.toString().trim()));

  let browser;
  try {
    await waitForServer(BASE_URL);
    console.log('[2/5] Preview server responsive at', BASE_URL);
    browser = await chromium.launch({ headless: true });
    // ---------------- Anonymous context ----------------
    const anonContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG' });
    const anonPage = await anonContext.newPage();

    console.log('[3/5] Phase A — single <h1> per public view + header screenshots');
    // Header unified (anonymous): exactly one access element.
    await anonPage.goto(`${BASE_URL}/`);
    await anonPage.waitForTimeout(800);
    const loginButtons = await anonPage.locator('.login-button').count();
    record('HEADER', 'anonymous header has single access element', loginButtons === 1 ? 'PASS' : 'FAIL', `.login-button count = ${loginButtons}`);
    await shot(anonPage, 'header-anonymous-home');
    const anonLoginText = await anonPage.locator('.login-button').first().textContent();
    record('HEADER', 'anonymous button routes to /login', /تسجيل الدخول|Login/i.test(anonLoginText || '') ? 'PASS' : 'FAIL', `text="${(anonLoginText || '').trim()}"`);

    for (const route of ['/', '/about', '/login', '/certificate']) {
      await anonPage.goto(`${BASE_URL}${route}`);
      await anonPage.waitForTimeout(700);
      const count = await countH1(anonPage);
      record('H1', `public view ${route}`, count === 1 ? 'PASS' : 'FAIL', `h1 count = ${count}`);
    }

    console.log('[3/5] Phase B — /dashboard anonymous redirect → /login');
    await anonPage.goto(`${BASE_URL}/dashboard`);
    await anonPage.waitForURL((u) => u.pathname.endsWith('/login') || u.pathname.includes('/login'), { timeout: 8000 }).catch(() => {});
    await anonPage.waitForTimeout(700);
    const anonUrl = new URL(anonPage.url()).pathname;
    const loginOutcome = anonUrl.includes('/login') ? 'PASS' : 'FAIL';
    record('ROUTING', '/dashboard anonymous → /login', loginOutcome, `landed on ${anonUrl}`);
    const alertShown = await anonPage.getByText('يرجى تسجيل الدخول أولاً للوصول إلى مساحة عملك', { exact: false }).count();
    record('ROUTING', '/dashboard anonymous shows alert state on /login', alertShown > 0 ? 'PASS' : 'FAIL', `alert banner visible count = ${alertShown}`);
    await shot(anonPage, 'dashboard-anonymous-redirect');
    await anonContext.close();

    // ---------------- Authenticated context (admin) ----------------
    console.log('[3/5] Phase C — authenticated /dashboard redirects by role');
    const roles = [
      { email: 'admin@tka.test', path: '/admin', shot: 'dashboard-redirect-admin' },
      { email: 'trainer@tka.test', path: '/trainer', shot: 'dashboard-redirect-trainer' },
      { email: 'supervisor@tka.test', path: '/supervisor', shot: 'dashboard-redirect-supervisor' },
      { email: 'student@tka.test', path: '/student', shot: 'dashboard-redirect-student' },
      { email: 'guardian@tka.test', path: '/guardian', shot: 'dashboard-redirect-guardian' },
    ];
    // Admin context is reused below for modal tests.
    const adminContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG' });
    const adminPage = await login(adminContext, 'admin@tka.test');

    await adminPage.goto(`${BASE_URL}/dashboard`);
    await adminPage.waitForURL((u) => u.pathname.includes('/admin'), { timeout: 8000 }).catch(() => {});
    await adminPage.waitForTimeout(900);
    let roleUrl = new URL(adminPage.url()).pathname;
    record('ROUTING', '/dashboard admin → /admin', roleUrl.includes('/admin') ? 'PASS' : 'FAIL', `landed on ${roleUrl}`);
    await shot(adminPage, 'dashboard-redirect-admin');
    const authLoginButtons = await adminPage.locator('.login-button').count();
    const authLoginText = (await adminPage.locator('.login-button').first().textContent()) || '';
    record('HEADER', 'authenticated header single «حسابي» element', authLoginButtons === 1 ? 'PASS' : 'FAIL', `.login-button count = ${authLoginButtons}, text="${authLoginText.trim()}"`);
    await shot(adminPage, roles[0].shot.replace('dashboard-redirect-admin', 'header-authenticated-admin'));

    for (const role of roles.slice(1)) {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG' });
      const p = await login(ctx, role.email);
      await p.goto(`${BASE_URL}/dashboard`);
      await p.waitForURL((u) => u.pathname.includes(role.path), { timeout: 8000 }).catch(() => {});
      await p.waitForTimeout(700);
      roleUrl = new URL(p.url()).pathname;
      record('ROUTING', `/dashboard ${role.email.split('@')[0]} → ${role.path}`, roleUrl.includes(role.path) ? 'PASS' : 'FAIL', `landed on ${roleUrl}`);
      await shot(p, role.shot);
      await ctx.close();
    }

    console.log('[3/5] Phase D — single <h1> per workspace view (admin)');
    for (const route of ['/admin', '/admin/users', '/admin/courses', '/admin/groups', '/admin/admissions', '/admin/finance']) {
      await adminPage.goto(`${BASE_URL}${route}`);
      await adminPage.waitForTimeout(1000);
      const count = await countH1(adminPage);
      record('H1', `admin view ${route}`, count === 1 ? 'PASS' : 'FAIL', `h1 count = ${count}`);
    }
    await adminPage.goto(`${BASE_URL}/admin`);
    await adminPage.waitForTimeout(900);

    console.log('[3/5] Phase E — admin modals (open → trap → Escape → focus return)');
    await adminPage.goto(`${BASE_URL}/admin/users`);
    await adminPage.waitForTimeout(1200);
    await testModal(adminPage, 'MODAL(admin)', 'users role management', `button:has-text("إدارة الأدوار والأذونات")`, 'إدارة أدوار وصلاحيات المستخدم', 'modal-admin-user-roles');
    await adminPage.goto(`${BASE_URL}/admin/courses`);
    await adminPage.waitForTimeout(900);
    await testModal(adminPage, 'MODAL(admin)', 'create course', `button:has-text("إضافة مقرر دراسي جديد")`, 'إضافة مقرر دراسي جديد', 'modal-admin-create-course');
    await adminPage.goto(`${BASE_URL}/admin/groups`);
    await adminPage.waitForTimeout(1000);
    await testModal(adminPage, 'MODAL(admin)', 'create group', `button:has-text("إنشاء مجموعة دراسية جديدة")`, 'إنشاء مجموعة دراسية جديدة', 'modal-admin-create-group');
    await testModal(adminPage, 'MODAL(admin)', 'assign trainer to group', `button:has-text("إسناد مدرب")`, 'إسناد مدرب للمجموعة', 'modal-admin-assign-trainer');
    await testModal(adminPage, 'MODAL(admin)', 'schedule jitsi lesson', `button:has-text("جدولة محاضرة (Jitsi)")`, 'جدولة محاضرة تفاعلية (Jitsi)', 'modal-admin-schedule-lesson');
    await adminPage.goto(`${BASE_URL}/admin/admissions`);
    await adminPage.waitForTimeout(1000);
    await testModal(adminPage, 'MODAL(admin)', 'admission approve & enroll', `button:has-text("قبول وتسكين")`, 'قبول وتسكين الطالب', 'modal-admin-admission-enroll');
    await testModal(adminPage, 'MODAL(admin)', 'admission correction request', `button:has-text("طلب تصحيح")`, 'طلب تصحيح / استكمال بيانات', 'modal-admin-admission-correction');
    await testModal(adminPage, 'MODAL(admin)', 'admission reject', `button:has-text("رفض")`, 'رفض طلب القبول', 'modal-admin-admission-reject');
    await adminPage.goto(`${BASE_URL}/admin/finance`);
    await adminPage.waitForTimeout(1000);
    await testModal(adminPage, 'MODAL(admin)', 'record payment (finance ops)', `button:has-text("تسجيل سداد كامل")`, 'تسجيل سداد كامل', 'modal-admin-finance-pay');

    await adminContext.close();

    // ---------------- Trainer context ----------------
    console.log('[3/5] Phase F — single <h1> per trainer view + trainer modals');
    const trainerContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG' });
    const trainerPage = await login(trainerContext, 'trainer@tka.test');

    // h1 audit on trainer workspace views
    await trainerPage.goto(`${BASE_URL}/trainer/lessons`);
    await trainerPage.waitForTimeout(1000);
    let h1count = await countH1(trainerPage);
    record('H1', 'trainer view /trainer/lessons', h1count === 1 ? 'PASS' : 'FAIL', `h1 count = ${h1count}`);

    await testModal(trainerPage, 'MODAL(trainer)', 'schedule new lecture', `button:has-text("جدولة محاضرة جديدة")`, 'جدولة محاضرة جديدة', 'modal-trainer-schedule-lecture');
    await testModal(trainerPage, 'MODAL(trainer)', 'edit lecture details', `button:has-text("تعديل")`, 'تعديل بيانات المحاضرة', 'modal-trainer-edit-lecture');

    await trainerPage.goto(`${BASE_URL}/trainer/assessments`);
    await trainerPage.waitForTimeout(1000);
    h1count = await countH1(trainerPage);
    record('H1', 'trainer view /trainer/assessments', h1count === 1 ? 'PASS' : 'FAIL', `h1 count = ${h1count}`);
    const enrollSelect = trainerPage.locator('select').first();
    const enrollOpts = (await enrollSelect.count()) > 0 ? await enrollSelect.locator('option').count() : 0;
    if (enrollOpts > 1) {
      // Select a student enrollment so the approval opener becomes enabled.
      await enrollSelect.selectOption({ index: 1 }).catch(() => {});
      await trainerPage.waitForTimeout(1200);
    }
    await testModal(trainerPage, 'MODAL(trainer)', 'final assessment approval confirm', `button:has-text("اعتماد التقييم النهائي")`, 'تأكيد اعتماد التقييم النهائي', 'modal-trainer-assessment-confirm');

    await trainerPage.goto(`${BASE_URL}/trainer/attendance`);
    await trainerPage.waitForTimeout(1000);
    h1count = await countH1(trainerPage);
    record('H1', 'trainer view /trainer/attendance', h1count === 1 ? 'PASS' : 'FAIL', `h1 count = ${h1count}`);
    // Select first available lesson to enable the approval opener.
    const lessonSelect = trainerPage.locator('select').first();
    const selectCount = await lessonSelect.count();
    const lessonOptions = selectCount > 0 ? await lessonSelect.locator('option').count() : 0;
    let attendanceOpenerReady = false;
    if (selectCount > 0 && lessonOptions > 1) {
      await lessonSelect.selectOption({ index: 1 }).catch(() => {});
      await trainerPage.waitForTimeout(1200);
      attendanceOpenerReady = (await trainerPage.locator('button:has-text("اعتماد وقفل نهائي")').count()) > 0;
    }
    if (attendanceOpenerReady) {
      await testModal(trainerPage, 'MODAL(trainer)', 'attendance final approval confirm', `button:has-text("اعتماد وقفل نهائي")`, 'تأكيد اعتماد وقفل حضور المحاضرة', 'modal-trainer-attendance-approval');
    } else {
      record('MODAL(trainer)', 'attendance final approval confirm', 'SKIP', 'no selectable lesson with unapproved students on this trainer account');
    }
    await trainerContext.close();

    // ---------------- Supervisor context ----------------
    console.log('[3/5] Phase G — single <h1> supervisor views + supervisor modals');
    const supContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG' });
    const supPage = await login(supContext, 'supervisor@tka.test');

    await supPage.goto(`${BASE_URL}/supervisor/admissions`);
    await supPage.waitForTimeout(1000);
    let supH1 = await countH1(supPage);
    record('H1', 'supervisor view /supervisor/admissions', supH1 === 1 ? 'PASS' : 'FAIL', `h1 count = ${supH1}`);
    await testModal(supPage, 'MODAL(supervisor)', 'admission approve & enroll', `button:has-text("قبول وتسكين")`, 'قبول وتسكين الطالب', 'modal-sup-admission-enroll');
    await testModal(supPage, 'MODAL(supervisor)', 'admission correction request', `button:has-text("طلب تصحيح")`, 'طلب تصحيح / استكمال بيانات', 'modal-sup-admission-correction');
    await testModal(supPage, 'MODAL(supervisor)', 'admission reject', `button:has-text("رفض")`, 'رفض طلب القبول', 'modal-sup-admission-reject');

    await supPage.goto(`${BASE_URL}/supervisor/finance`);
    await supPage.waitForTimeout(1000);
    supH1 = await countH1(supPage);
    record('H1', 'supervisor view /supervisor/finance', supH1 === 1 ? 'PASS' : 'FAIL', `h1 count = ${supH1}`);
    await testModal(supPage, 'MODAL(supervisor)', 'record payment (dues manager)', `button:has-text("تسجيل سداد كامل")`, 'تسجيل سداد كامل', 'modal-sup-finance-pay');
    await supContext.close();

    // ---------------- Summary ----------------
    console.log('====================================================');
    const pass = results.filter((r) => r.status === 'PASS').length;
    const fail = results.filter((r) => r.status === 'FAIL').length;
    const skip = results.filter((r) => r.status === 'SKIP').length;
    console.log(`Summary: ${pass} passed · ${fail} failed · ${skip} skipped (data-availability)`);
    console.log('====================================================');
    fs.writeFileSync(path.join(EVIDENCE_DIR, 'results.json'), JSON.stringify(results, null, 2));
  } finally {
    if (browser) await browser.close();
    preview.kill();
  }
}

run().catch((err) => {
  console.error('WP-5 verification crashed:', err);
  process.exit(1);
});
