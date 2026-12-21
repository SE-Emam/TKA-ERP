// Runs the rendered-state test for the guardian attendance tab (D-T5).
//
// The component is TSX and this suite runs on plain node, so the entry is
// bundled with the esbuild that ships with vite, inside the repository so node
// resolves react from the project's own node_modules, and removed afterwards.
//
// Run with: node tests/unit/guardianAttendanceRender.test.mjs
import { buildSync } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const outdir = mkdtempSync(join(process.cwd(), '.guardian-attendance-render-'));
const outfile = join(outdir, 'guardianAttendance.mjs');

buildSync({
  entryPoints: ['tests/unit/render/guardianAttendance.test.tsx'],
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
