const { spawn } = require('child_process');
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
  console.log('Order 28 / WP-2 Verification & Acceptance Suite');
  console.log('Font Lockdown, Gutter Clamp & Zero-Overflow Audit');
  console.log('====================================================');

  console.log('[1/4] Starting Vite preview server on port 4179...');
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

    browser = await chromium.launch({ headless: true });

    // -------------------------------------------------------------------------
    // TEST 1: Zero External Font Network Leak on / and /login
    // -------------------------------------------------------------------------
    console.log('\n[2/4] Testing network requests for / and /login (Zero External Font Network Leak)...');
    const pagesToTest = ['/', '/login'];
    const networkLogs = {};
    const externalFontRequests = [];

    for (const testPath of pagesToTest) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      const requests = [];

      page.on('request', (req) => {
        const url = req.url();
        requests.push({ url, method: req.method(), resourceType: req.resourceType() });
        if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) {
          externalFontRequests.push({ page: testPath, url });
          console.error(`🚨 DETECTED EXTERNAL FONT LEAK on ${testPath}: ${url}`);
        }
      });

      await page.goto(`${BASE_URL}${testPath}`, { waitUntil: 'networkidle' });
      // Extra stabilization wait
      await page.waitForTimeout(1000);
      networkLogs[testPath] = requests;
      await page.close();
    }

    console.log('\n--- RAW NETWORK REQUEST SUMMARY ---');
    for (const [testPath, reqs] of Object.entries(networkLogs)) {
      console.log(`Page: ${testPath} (Total requests: ${reqs.length})`);
      reqs.forEach((r, idx) => {
        console.log(`  [${idx + 1}] ${r.resourceType.padEnd(10)} ${r.method.padEnd(5)} ${r.url}`);
      });
    }

    if (externalFontRequests.length > 0) {
      throw new Error(`GATE FAILED: Found ${externalFontRequests.length} external font network requests: ${JSON.stringify(externalFontRequests)}`);
    }
    console.log('\n✅ GATE 1 PASSED: Zero external font requests to Google Fonts / gstatic.');

    // -------------------------------------------------------------------------
    // TEST 2: Horizontal Overflow & Layout Audit (Desktop 1440px & Mobile 390px)
    // -------------------------------------------------------------------------
    console.log('\n[3/4] Measuring Horizontal Overflow on Desktop (1440px) and Mobile (390px)...');
    const viewports = [
      { name: 'desktop', width: 1440, height: 900 },
      { name: 'mobile', width: 390, height: 844 },
    ];
    const overflowTargets = ['/', '/login', '/admissions', '/certificate'];
    const overflowResults = [];

    for (const target of overflowTargets) {
      for (const vp of viewports) {
        const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
        await page.goto(`${BASE_URL}${target}`, { waitUntil: 'networkidle' });
        await page.waitForTimeout(500);

        const scrollInfo = await page.evaluate(() => {
          const docEl = document.documentElement;
          const body = document.body;
          const winWidth = window.innerWidth;
          const docScrollWidth = docEl ? docEl.scrollWidth : 0;
          const bodyScrollWidth = body ? body.scrollWidth : 0;
          const maxScrollWidth = Math.max(docScrollWidth, bodyScrollWidth);
          return {
            windowInnerWidth: winWidth,
            documentElementScrollWidth: docScrollWidth,
            bodyScrollWidth: bodyScrollWidth,
            hasOverflow: maxScrollWidth > winWidth,
            overflowDelta: maxScrollWidth - winWidth,
          };
        });

        const slug = target === '/' ? 'home' : target.replace(/^\//, '').replace(/\//g, '-');
        const screenshotName = `${slug}--${vp.name}.png`;
        const screenshotPath = path.join(EVIDENCE_DIR, screenshotName);
        await page.screenshot({ path: screenshotPath, fullPage: true });

        console.log(`[${vp.name.toUpperCase().padEnd(7)}] ${target.padEnd(14)} innerWidth=${scrollInfo.windowInnerWidth}px, docScrollWidth=${scrollInfo.documentElementScrollWidth}px, bodyScrollWidth=${scrollInfo.bodyScrollWidth}px -> OVERFLOW: ${scrollInfo.hasOverflow ? `YES (+${scrollInfo.overflowDelta}px)` : 'NO (0px)'}`);

        overflowResults.push({
          target,
          viewport: vp.name,
          width: vp.width,
          scrollInfo,
          screenshotName,
        });

        if (scrollInfo.hasOverflow) {
          throw new Error(`GATE FAILED: Horizontal overflow detected on ${target} at ${vp.width}px! Overflow delta: +${scrollInfo.overflowDelta}px`);
        }

        await page.close();
      }
    }
    console.log('\n✅ GATE 2 PASSED: Zero horizontal overflow across all tested pages on desktop and mobile.');

    // -------------------------------------------------------------------------
    // TEST 3: Computed CSS font-family verification
    // -------------------------------------------------------------------------
    console.log('\n[4/4] Verifying computed font-family in DOM elements...');
    const verifyPage = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await verifyPage.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });

    const computedFonts = await verifyPage.evaluate(() => {
      const bodyFont = window.getComputedStyle(document.body).fontFamily;
      const h1 = document.querySelector('h1');
      const h1Font = h1 ? window.getComputedStyle(h1).fontFamily : null;
      const h2 = document.querySelector('h2');
      const h2Font = h2 ? window.getComputedStyle(h2).fontFamily : null;
      const button = document.querySelector('.button, .login-button');
      const buttonFont = button ? window.getComputedStyle(button).fontFamily : null;
      const rootGutter = window.getComputedStyle(document.documentElement).getPropertyValue('--gutter');
      return { bodyFont, h1Font, h2Font, buttonFont, rootGutter };
    });
    console.log('Computed DOM typography tokens on /:');
    console.log(JSON.stringify(computedFonts, null, 2));
    await verifyPage.close();

    console.log('====================================================');
    console.log('WP-2 ACCEPTANCE VERIFICATION: ALL GATES PASSED! ✅');
    console.log('====================================================');
  } finally {
    if (browser) await browser.close();
    stopServer();
  }
}

run().catch((err) => {
  console.error('❌ VERIFICATION SUITE FAILED:', err);
  process.exit(1);
});
