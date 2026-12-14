/**
 * Generates the CEO portrait derivatives from the source photograph.
 *
 *   src/assets/ceo-portrait.jpg  (source, 1875x2500)
 *   src/assets/ceo-portrait.webp (1200x1200, desktop and tablet tile)
 *   src/assets/ceo-avatar.webp   (256x256, phone circle)
 *
 * The crops are anchored on the head: the tile keeps the top of the frame and
 * the avatar frames the face. Run: node scripts/generate-ceo-assets.mjs
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'src/assets/ceo-portrait.jpg');

if (!fs.existsSync(source)) {
  console.error(`Missing source photograph: ${source}`);
  process.exit(1);
}

const dataUri = `data:image/jpeg;base64,${fs.readFileSync(source).toString('base64')}`;

/**
 * Portrait canvas for the desktop and tablet tile.
 *
 * The photograph is no longer cut square. It sits at the full width of a
 * 1000x1400 canvas, aligned to the bottom, which leaves a clear white band
 * above the head (67 px of canvas plus the photograph's own margin). The CSS
 * then dissolves the lower part of the canvas into the card, so the suit fades
 * out instead of ending on a hard edge.
 */
async function framedTile(browser, width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  const photoWidth = width;
  await page.setContent(
    `<html><body style="margin:0;background:#fff">
       <div style="width:${width}px;height:${height}px;overflow:hidden;background:#fff;display:flex;flex-direction:column;justify-content:flex-end">
         <img src="${dataUri}" style="width:${photoWidth}px;height:auto;display:block">
       </div>
     </body></html>`,
  );
  const buffer = await page.screenshot({ omitBackground: true });
  await page.close();
  return buffer;
}

/** Square crop used for the small phone circle. */
async function crop(browser, size, objectPosition) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(
    `<html><body style="margin:0">
       <img src="${dataUri}" style="width:${size}px;height:${size}px;object-fit:cover;object-position:${objectPosition};display:block">
     </body></html>`,
  );
  const buffer = await page.screenshot({ omitBackground: true });
  await page.close();
  return buffer;
}

const browser = await chromium.launch({ headless: true });
const tile = await framedTile(browser, 1000, 1400);
const avatar = await crop(browser, 256, '50% 16%');
await browser.close();

const tmp = path.join(root, '.tmp');
fs.mkdirSync(tmp, { recursive: true });

const outputs = [
  { png: path.join(tmp, 'ceo-portrait.png'), webp: path.join(root, 'src/assets/ceo-portrait.webp'), quality: 86, buffer: tile },
  { png: path.join(tmp, 'ceo-avatar.png'), webp: path.join(root, 'src/assets/ceo-avatar.webp'), quality: 88, buffer: avatar },
];

for (const item of outputs) {
  fs.writeFileSync(item.png, item.buffer);
  execFileSync('cwebp', ['-quiet', '-q', String(item.quality), item.png, '-o', item.webp]);
  const kb = Math.round(fs.statSync(item.webp).size / 1024);
  console.log(`${path.basename(item.webp)} — ${kb} KB`);
}
