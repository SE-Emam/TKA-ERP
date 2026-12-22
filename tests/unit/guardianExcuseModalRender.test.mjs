// Runs the rendered-state test for the absence-excuse dialog (item 1b).
//
// The component is TSX and this suite runs on plain node, so the entry is
// bundled with the esbuild that ships with vite, inside the repository so node
// resolves react from the project's own node_modules, and removed afterwards.
//
// Run with: node tests/unit/guardianExcuseModalRender.test.mjs
import { buildSync } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const outdir = mkdtempSync(join(process.cwd(), '.guardian-excuse-render-'));
const outfile = join(outdir, 'guardianExcuseModal.mjs');

buildSync({
  entryPoints: ['tests/unit/render/guardianExcuseModal.test.tsx'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  jsx: 'automatic',
  outfile,
  external: ['react', 'react-dom', 'react-dom/server', 'react/jsx-runtime'],
  logLevel: 'warning',
});

const run = spawnSync(process.execPath, [outfile], { stdio: 'inherit' });
rmSync(outdir, { recursive: true, force: true });
process.exit(run.status ?? 1);
