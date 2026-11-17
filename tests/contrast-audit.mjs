/**
 * Contrast audit for the public pages.
 *
 * Walks every text-bearing element in the browser, resolves the effective
 * background by walking up the tree, and compares the foreground against it
 * with the WCAG 2.2 AA thresholds (4.5:1 for normal text, 3:1 for large
 * text: 24px, or 18.66px and bold).
 *
 * Run:  node tests/contrast-audit.mjs [base-url]
 * The base URL defaults to the local preview on port 4173.
 */
import { chromium } from 'playwright';

const BASE = (process.argv[2] || 'http://127.0.0.1:4173').replace(/\/$/, '');

const ROUTES = [
  '/en', '/ar',
  '/en/about', '/ar/about',
  '/en/programs', '/ar/programs',
  '/en/tech-makers', '/ar/tech-makers',
  '/en/techno-math', '/ar/techno-math',
  '/en/tech-english', '/ar/tech-english',
  '/en/digitalization', '/ar/digitalization',
  '/en/free-courses', '/ar/free-courses',
  '/en/admissions', '/ar/admissions',
  '/en/certificate', '/ar/certificate',
  '/en/privacy', '/ar/privacy',
  '/en/login', '/ar/login',
];

const AUDIT = () => {
  const parse = (value) => {
    const match = value.match(/rgba?\(([^)]+)\)/);
    if (!match) return null;
    const parts = match[1].split(',').map((p) => parseFloat(p));
    return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
  };
  const over = (fg, bg) => ({
    r: fg.r * fg.a + bg.r * (1 - fg.a),
    g: fg.g * fg.a + bg.g * (1 - fg.a),
    b: fg.b * fg.a + bg.b * (1 - fg.a),
    a: 1,
  });
  const luminance = ({ r, g, b }) => {
    const f = (c) => {
      const v = c / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const ratio = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const effectiveBackground = (element) => {
    let node = element;
    let stack = [];
    while (node && node !== document.documentElement) {
      const bg = parse(getComputedStyle(node).backgroundColor);
      if (bg && bg.a > 0) {
        stack.push(bg);
        if (bg.a === 1) break;
      }
      node = node.parentElement;
    }
    let result = { r: 255, g: 255, b: 255, a: 1 };
    for (const layer of stack.reverse()) result = over(layer, result);
    return result;
  };

  const failures = [];
  const elements = [...document.querySelectorAll('body *')];
  for (const element of elements) {
    const text = [...element.childNodes]
      .filter((node) => node.nodeType === 3)
      .map((node) => node.textContent.trim())
      .join(' ')
      .trim();
    if (!text) continue;
    const style = getComputedStyle(element);
    if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) < 0.15) continue;
    const rect = element.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) continue;

    const fg = parse(style.color);
    if (!fg) continue;
    const bg = effectiveBackground(element);
    const solidFg = fg.a < 1 ? over(fg, bg) : fg;
    const value = ratio(solidFg, bg);

    const size = parseFloat(style.fontSize);
    const weight = Number(style.fontWeight) || 400;
    const large = size >= 24 || (size >= 18.66 && weight >= 700);
    const required = large ? 3 : 4.5;
    if (value < required) {
      failures.push({
        text: text.slice(0, 48),
        ratio: Number(value.toFixed(2)),
        required,
        size,
        weight,
        color: style.color,
        background: `rgb(${Math.round(bg.r)}, ${Math.round(bg.g)}, ${Math.round(bg.b)})`,
        selector: element.tagName.toLowerCase() + (element.className ? '.' + String(element.className).split(' ')[0] : ''),
      });
    }
  }
  return failures;
};

const browser = await chromium.launch({ headless: true });
let total = 0;
const report = [];

for (const route of ROUTES) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(`${BASE}${route}`, { waitUntil: 'networkidle' }).catch(() => {});
  await page.waitForTimeout(900);
  const failures = await page.evaluate(AUDIT);
  total += failures.length;
  if (failures.length) report.push({ route, failures });
  console.log(`${failures.length === 0 ? 'PASS' : 'FAIL'} ${route} — ${failures.length} failing text nodes`);
  await page.close();
}

await browser.close();

for (const entry of report) {
  console.log(`\n### ${entry.route}`);
  for (const failure of entry.failures.slice(0, 12)) {
    console.log(
      `  ${failure.ratio}:1 (needs ${failure.required}:1)  ${failure.size}px/${failure.weight}  ${failure.selector}  "${failure.text}"  ${failure.color} on ${failure.background}`,
    );
  }
}

console.log(`\n${total} failing text nodes across ${ROUTES.length} routes`);
process.exit(total === 0 ? 0 : 1);
