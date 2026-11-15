/**
 * Generates the social preview image (public/og-image.png, 1200x630).
 *
 * Uses the site's own hero artwork, brand blue and wordmark, with the copy
 * already published on the site. Run with the local dev server not required:
 * the image is built from the repository assets.
 *
 *   node scripts/generate-og-image.mjs
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hero = fs.readFileSync(path.join(root, 'web/assets/hero-tka.webp')).toString('base64');
const logo = fs.readFileSync(path.join(root, 'web/assets/logo-white-header.webp')).toString('base64');

const html = `<!doctype html>
<html><head><meta charset="utf-8"><style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { width: 1200px; height: 630px; overflow: hidden; position: relative;
         font-family: -apple-system, 'Helvetica Neue', Arial, sans-serif; background: #0846ed; }
  .photo { position: absolute; inset: 0; }
  .photo img { width: 100%; height: 100%; object-fit: cover; }
  .veil { position: absolute; inset: 0;
          background: linear-gradient(100deg, rgba(8,70,237,0.96) 0%, rgba(8,70,237,0.86) 42%, rgba(7,54,186,0.35) 100%); }
  .panel { position: absolute; inset: 0; padding: 64px 72px; display: flex;
           flex-direction: column; justify-content: space-between; color: #fff; }
  .brand { display: flex; align-items: center; gap: 20px; }
  .brand img { width: 190px; height: auto; }
  .brand span { font-size: 26px; font-weight: 700; letter-spacing: 0.16em; color: #ffca37; }
  .copy { max-width: 720px; }
  h1 { font-size: 66px; line-height: 1.16; font-weight: 700; letter-spacing: -0.01em; }
  p { margin-top: 26px; font-size: 30px; color: #d7dce8; }
</style></head>
<body>
  <div class="photo"><img src="data:image/webp;base64,${hero}" alt=""></div>
  <div class="veil"></div>
  <div class="panel">
    <div class="brand"><img src="data:image/webp;base64,${logo}" alt="TKA Egypt"><span>TKA EGYPT</span></div>
    <div class="copy">
      <h1>We combine learning<br>and technology.</h1>
      <p>Learn, make, grow.</p>
    </div>
  </div>
</body></html>`;

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html, { waitUntil: 'load' });
await page.screenshot({ path: path.join(root, 'public/og-image.png') });
await browser.close();

const size = fs.statSync(path.join(root, 'public/og-image.png')).size;
console.log(`public/og-image.png written (${Math.round(size / 1024)} KB)`);
