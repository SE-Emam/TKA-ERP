/**
 * Generates the CEO portrait derivatives from the source photograph.
 *
 *   web/assets/ceo-portrait.jpg  (source, 1875x2500)
 *   web/assets/ceo-portrait.webp (1200x1200, desktop and tablet tile)
 *   web/assets/ceo-avatar.webp   (256x256, phone circle)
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
const source = path.join(root, 'web/assets/ceo-portrait.jpg');

if (!fs.existsSync(source)) {
  console.error(`Missing source photograph: ${source}`);
  process.exit(1);
}

const dataUri = `data:image/jpeg;base64,${fs.readFileSync(source).toString('base64')}`;

/**
 * Square frame for the desktop and tablet tile.
 *
 * A square crop of a 3:4 portrait leaves the head hard against the top edge:
 * the photograph only carries 38 px of white above the head at tile scale, so
 * any frame touches it. The photograph is therefore set at 68% of the frame
 * width and aligned to the bottom of a white canvas, which leaves a clear
 * white band above the head and keeps the border off the subject.
 */
async function framedTile(browser, size, widthRatio) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  const photoWidth = Math.round(size * widthRatio);
  await page.setContent(
    `<html><body style="margin:0;background:#fff">
       <div style="width:${size}px;height:${size}px;overflow:hidden;background:#fff;display:flex;flex-direction:column;justify-content:flex-end">
         <img src="${dataUri}" style="width:${photoWidth}px;height:auto;display:block;margin-left:${Math.round((size - photoWidth) / 2)}px">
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
const tile = await framedTile(browser, 1200, 0.68);
const avatar = await crop(browser, 256, '50% 16%');
await browser.close();

const tmp = path.join(root, '.tmp');
fs.mkdirSync(tmp, { recursive: true });

const outputs = [
  { png: path.join(tmp, 'ceo-portrait.png'), webp: path.join(root, 'web/assets/ceo-portrait.webp'), quality: 86, buffer: tile },
  { png: path.join(tmp, 'ceo-avatar.png'), webp: path.join(root, 'web/assets/ceo-avatar.webp'), quality: 88, buffer: avatar },
];

for (const item of outputs) {
  fs.writeFileSync(item.png, item.buffer);
  execFileSync('cwebp', ['-quiet', '-q', String(item.quality), item.png, '-o', item.webp]);
  const kb = Math.round(fs.statSync(item.webp).size / 1024);
  console.log(`${path.basename(item.webp)} — ${kb} KB`);
}
