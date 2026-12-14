/**
 * Runs the contrast audit end to end: build, serve, audit, clean up.
 *
 *   node tests/run-contrast-audit.mjs [--port 4173]
 *
 * `npm run test:contrast` calls this script. It exists because the audit needs a
 * running site and a real browser:
 *   - it builds the app and starts `vite preview` on the chosen port;
 *   - it installs Playwright's Chromium when the browser binary is missing
 *     (CI images do not ship it, and no workflow file change is needed);
 *   - it runs tests/contrast-audit.mjs against that server and passes its exit
 *     code through, so a failure here is a failure of the step.
 *
 * Environment:
 *   CONTRAST_PORT     port for the preview server (default 4173)
 *   CONTRAST_TIMEOUT  milliseconds to wait for the server (default 60000)
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import net from 'node:net';
import { chromium } from 'playwright';

const portFlag = process.argv.indexOf('--port');
const PORT = Number(portFlag !== -1 ? process.argv[portFlag + 1] : process.env.CONTRAST_PORT || 4173);
const HOST = '127.0.0.1';
const BASE = `http://${HOST}:${PORT}`;
const READY_TIMEOUT = Number(process.env.CONTRAST_TIMEOUT || 60000);

const fail = (message) => {
  console.error(`\nContrast audit could not run: ${message}`);
  process.exit(1);
};

if (!Number.isInteger(PORT) || PORT <= 0 || PORT > 65535) fail(`invalid port "${PORT}"`);

// 1. The audit drives a real browser, so make sure one is installed.
if (!existsSync(chromium.executablePath())) {
  console.log('Chromium is not installed; running `npx playwright install chromium`');
  const install = spawnSync('npx', ['playwright', 'install', 'chromium'], { stdio: 'inherit' });
  if (install.status !== 0) fail('installing Playwright Chromium failed');
  if (!existsSync(chromium.executablePath())) fail('Chromium is still missing after install');
}

// Some Linux images have the browser binary but not the shared libraries it
// links against; installing with system dependencies fixes that. It needs
// sudo, which GitHub-hosted runners provide.
const canLaunch = async () => {
  try {
    const probe = await chromium.launch({ headless: true });
    await probe.close();
    return true;
  } catch (error) {
    console.error(String(error).split('\n')[0]);
    return false;
  }
};
if (!(await canLaunch())) {
  console.log('Chromium cannot start; installing it with system dependencies');
  const withDeps = spawnSync('npx', ['playwright', 'install', '--with-deps', 'chromium'], { stdio: 'inherit' });
  if (withDeps.status !== 0 || !(await canLaunch())) fail('Chromium cannot start on this machine');
}

// 2. Audit the production build, not a stale dist/ directory.
console.log('Building the app for the contrast audit');
const build = spawnSync('npx', ['vite', 'build'], { stdio: 'inherit' });
if (build.status !== 0) fail('the production build failed');

// 3. Serve the build and wait until it answers. A port that is already taken is
// an error, not something to audit: another server would answer for the build.
const portInUse = await new Promise((resolve) => {
  const socket = net.connect({ host: HOST, port: PORT });
  socket.setTimeout(1000);
  socket.once('connect', () => {
    socket.destroy();
    resolve(true);
  });
  socket.once('timeout', () => {
    socket.destroy();
    resolve(false);
  });
  socket.once('error', () => resolve(false));
});
if (portInUse) fail(`port ${PORT} is already in use; stop that server or pass --port <port>`);

console.log(`Starting the preview server on ${BASE}`);
const server = spawn('npx', ['vite', 'preview', '--host', HOST, '--port', String(PORT), '--strictPort'], {
  stdio: ['ignore', 'pipe', 'pipe'],
  detached: true,
});
let serverOutput = '';
server.stdout.on('data', (chunk) => {
  serverOutput += chunk;
});
server.stderr.on('data', (chunk) => {
  serverOutput += chunk;
});

const stopServer = () => {
  if (server.exitCode !== null || server.signalCode !== null) return;
  try {
    process.kill(-server.pid, 'SIGTERM');
  } catch {
    try {
      server.kill('SIGTERM');
    } catch {
      /* already gone */
    }
  }
};
process.on('SIGINT', () => {
  stopServer();
  process.exit(130);
});
process.on('SIGTERM', () => {
  stopServer();
  process.exit(143);
});

const ready = async () => {
  const deadline = Date.now() + READY_TIMEOUT;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) return false;
    try {
      const response = await fetch(BASE, { redirect: 'manual' });
      if (response.status < 500) return true;
    } catch {
      /* not listening yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  return false;
};

if (!(await ready()) || server.exitCode !== null) {
  stopServer();
  fail(`the preview server did not start on ${BASE} within ${READY_TIMEOUT}ms\n${serverOutput}`);
}

// 4. Run the audit against the server we started and keep its verdict.
const audit = spawn(process.execPath, ['tests/contrast-audit.mjs', BASE], { stdio: 'inherit' });
const exitCode = await new Promise((resolve) => audit.on('exit', (code) => resolve(code ?? 1)));

stopServer();
process.exit(exitCode);
