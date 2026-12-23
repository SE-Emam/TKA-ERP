// Runs the rendered-state test for the About page's contact card (2026-12-23).
//
// The page is TSX and this suite runs on plain node, so the entry is bundled
// with the esbuild that ships with vite, inside the repository so node resolves
// react from the project's own node_modules, and removed afterwards. The page
// imports its stylesheet and its hero photographs, which a server render does
// not use: both are stubbed for the bundle only.
//
// Run with: node tests/unit/aboutContactCardRender.test.mjs
import { buildSync } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const outdir = mkdtempSync(join(process.cwd(), '.about-contact-render-'));
const outfile = join(outdir, 'aboutContactCard.mjs');

buildSync({
  entryPoints: ['tests/unit/render/aboutContactCard.test.tsx'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  jsx: 'automatic',
  outfile,
  external: ['react', 'react-dom', 'react-dom/server', 'react/jsx-runtime'],
  loader: { '.css': 'empty', '.webp': 'dataurl', '.png': 'dataurl', '.svg': 'dataurl' },
  logLevel: 'warning',
});

const run = spawnSync(process.execPath, [outfile], { stdio: 'inherit' });
rmSync(outdir, { recursive: true, force: true });
process.exit(run.status ?? 1);
