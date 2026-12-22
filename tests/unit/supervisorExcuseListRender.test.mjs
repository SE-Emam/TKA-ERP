// Runs the rendered-state test for the absence-excuse review list.
//
// Run with: node tests/unit/supervisorExcuseListRender.test.mjs
import { buildSync } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const outdir = mkdtempSync(join(process.cwd(), '.supervisor-excuse-render-'));
const outfile = join(outdir, 'supervisorExcuseList.mjs');

buildSync({
  entryPoints: ['tests/unit/render/supervisorExcuseList.test.tsx'],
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
