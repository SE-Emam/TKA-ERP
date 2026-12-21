// Runs the rendered-state test for the guardian linked-student block (D-T11).
//
// Run with: node tests/unit/guardianStudentListRender.test.mjs
import { buildSync } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const outdir = mkdtempSync(join(process.cwd(), '.guardian-list-render-'));
const outfile = join(outdir, 'guardianStudentList.mjs');

buildSync({
  entryPoints: ['tests/unit/render/guardianStudentList.test.tsx'],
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
