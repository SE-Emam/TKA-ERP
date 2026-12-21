/**
 * D-04 — the Tech English level card must not run the duration into the outcomes.
 *
 * The timeline panel under each level prints one meta line: the level duration
 * and the first two outcomes. It used to print them as one run of text, so it
 * read "3 شهور يقدم نفسه بثقة" with nothing between the two facts. This check
 * reads the rendered line in both languages at three widths, for all four
 * levels, and fails when the label or the separator is missing, or when the
 * duration is followed straight away by a word.
 *
 * It reads the real rendered page, so it fails for the same reason a visitor
 * would notice the defect. It needs a running server:
 *
 *   BASE_URL=http://127.0.0.1:4173 npx vite preview --port 4173 &
 *   BASE_URL=http://127.0.0.1:4173 node --experimental-strip-types tests/verify-tech-english-level-meta.ts
 *
 * OUT_DIR, when set, receives one screenshot of the level panel per language
 * and width.
 */
import { chromium } from 'playwright';
import * as fs from 'node:fs';
import * as path from 'node:path';

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:5173';
const OUT = process.env.OUT_DIR ?? '';

const EXPECT: Record<'ar' | 'en', { label: string; duration: string }> = {
  ar: { label: 'مدة المستوى:', duration: '3 شهور' },
  en: { label: 'Level duration:', duration: '3 months' },
};

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 800, height: 900 },
  { width: 1280, height: 900 },
];

const failures: string[] = [];
let checked = 0;

/**
 * Waits until exactly one level panel is fully shown.
 *
 * The panels share one grid cell and cross-fade (0.45s), so a screenshot taken
 * while two are visible shows both paragraphs on top of each other: a mixed
 * line that no single panel ever renders. Every capture and every read waits
 * for this, so the same state is captured in every run and a before/after pair
 * shows only what the patch changed.
 */
async function settlePanels(page: import('playwright').Page) {
  await page
    .waitForFunction(
      () => {
        const panels = Array.from(document.querySelectorAll('.te-tl-panel'));
        const shown = panels.filter((panel) => {
          const style = window.getComputedStyle(panel);
          return style.visibility !== 'hidden' && Number(style.opacity) > 0.99;
        });
        return shown.length === 1;
      },
      undefined,
      { timeout: 5000 },
    )
    .catch(() => {
      failures.push('the level panels never settled on a single visible panel');
    });
}

async function main() {
  if (OUT) fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true });

  for (const locale of ['ar', 'en'] as const) {
    for (const viewport of VIEWPORTS) {
      const page = await browser.newPage({ viewport });
      try {
        await page.goto(`${BASE}/${locale}/tech-english`, { waitUntil: 'load' });
        await page.waitForSelector('.te-tl-station', { timeout: 20000 });
        const stations = page.locator('.te-tl-station');
        const levels = await stations.count();
        if (levels !== 4) {
          failures.push(`${locale} @${viewport.width}: expected 4 level stations, found ${levels}`);
        }

        for (let index = 0; index < levels; index += 1) {
          await stations.nth(index).click();
          await settlePanels(page);
          const panel = page.locator('.te-tl-panel.is-active .te-tl-meta');
          const raw = (await panel.textContent()) ?? '';
          const text = raw.replace(/\s+/g, ' ').trim();
          checked += 1;

          const { label, duration } = EXPECT[locale];
          const where = `${locale} @${viewport.width} level ${index + 1}`;
          if (!text.startsWith(label)) {
            failures.push(`${where}: the line does not open with the label "${label}": "${text}"`);
          }
          if (!text.includes(`${duration} ·`)) {
            failures.push(`${where}: the duration is not followed by a separator: "${text}"`);
          }
          if (new RegExp(`${duration}\\s*[\\u0600-\\u06FFA-Za-z]`).test(text)) {
            failures.push(`${where}: the duration runs straight into the next word: "${text}"`);
          }
          console.log(`${where}: ${text}`);
        }

        if (OUT) {
          // Level 1 in every capture: the same card before and after the patch,
          // so the pair differs only where the patch changed the line.
          await stations.nth(0).click();
          await settlePanels(page);
          await page.locator('.te-tl').scrollIntoViewIfNeeded();
          await page.waitForTimeout(300);
          await page
            .locator('.te-tl')
            .screenshot({ path: path.join(OUT, `level-meta-${locale}-${viewport.width}.png`) });
        }
      } catch (error) {
        failures.push(`${locale} @${viewport.width}: ${(error as Error).message}`);
      } finally {
        await page.close();
      }
    }
  }

  await browser.close();

  if (failures.length) {
    console.error(`\nFAILED (${failures.length} of ${checked} level lines checked)`);
    for (const failure of failures) console.error(`  - ${failure}`);
    process.exit(1);
  }
  console.log(`\nPASSED: ${checked} level lines carry the label and the separator`);
}

void main();
