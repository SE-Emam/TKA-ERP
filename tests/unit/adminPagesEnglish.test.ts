// Every admin page must read in English on an English page.
//
// The pages array in AdminWorkspace.tsx holds one Arabic label, title and
// description per page, and the shell translates each through t(), which is
// enDictionary[source] ?? source. A page added without its dictionary entry
// therefore renders Arabic on /en and nothing fails: the placement page shipped
// that way and read in Arabic beside twelve pages that read in English.
//
// This test fails on that, and on an entry whose English side still carries
// Arabic script. It reads the component's source rather than importing it,
// because the component is a TSX module and this suite runs on plain node.
//
// Run with: node --experimental-strip-types tests/unit/adminPagesEnglish.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { enDictionary } from '../../src/i18n/dictionary.en.ts';

const SOURCE = new URL('../../src/features/admin/AdminWorkspace.tsx', import.meta.url);
const source = readFileSync(SOURCE, 'utf8');

const ARABIC = /[\u0600-\u06FF]/;

interface AdminPageEntry {
  id: string;
  label: string;
  title: string;
  description: string;
}

function readPages(): AdminPageEntry[] {
  const block = source.slice(source.indexOf('const pages:'), source.indexOf('function LiveAdminTable'));
  const entries = [...block.matchAll(
    /\{ id: '([\w-]+)', path: '[^']*', label: '([^']*)', title: '([^']*)', description: '([^']*)' \}/g,
  )];
  return entries.map((m) => ({ id: m[1], label: m[2], title: m[3], description: m[4] }));
}

const results: string[] = [];
function test(name: string, fn: () => void) {
  fn();
  results.push(`PASS ${name}`);
}

const pages = readPages();

test('every admin page in the shell is found', () => {
  // If the array is reshaped, this fails loudly rather than passing on nothing.
  assert.ok(pages.length >= 13, `expected at least 13 admin pages, read ${pages.length}`);
});

test('every admin page label, title and description has an English entry', () => {
  const missing: string[] = [];
  for (const page of pages) {
    for (const field of ['label', 'title', 'description'] as const) {
      if (!(page[field] in enDictionary)) missing.push(`${page.id}.${field}: ${page[field]}`);
    }
  }
  assert.deepEqual(missing, [], `admin page copy with no English entry:\n${missing.join('\n')}`);
});

test('no English admin page copy carries Arabic script', () => {
  const leaking: string[] = [];
  for (const page of pages) {
    for (const field of ['label', 'title', 'description'] as const) {
      const english = enDictionary[page[field]];
      if (english && ARABIC.test(english)) leaking.push(`${page.id}.${field}: ${english}`);
    }
  }
  assert.deepEqual(leaking, [], `English admin page copy still in Arabic:\n${leaking.join('\n')}`);
});

console.log(results.join('\n'));
console.log(`\n${results.length} unit cases PASSED`);
