// Runs the rendered-state test for the administrator's additional-link queue.
//
// The queue's network module is replaced with a stub: this test is about the
// states the table draws, not about Supabase.
//
// Run with: node tests/unit/adminLinkRequestsRender.test.mjs
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const outdir = mkdtempSync(join(process.cwd(), '.admin-link-render-'));
const outfile = join(outdir, 'adminLinkRequests.mjs');

const stubNetwork = {
  name: 'stub-network',
  setup(build) {
    build.onResolve({ filter: /\/guardianLinkRequestsAdmin$/ }, (args) => ({ path: args.path, namespace: 'stub' }));
    build.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
      contents:
        'export const readLinkRequestQueue = async () => ({ data: null, error: null });\n' +
        'export const resolveStudentCode = async () => ({ data: null, error: null });\n' +
        'export const decideLinkRequest = async () => ({ error: null });\n',
      loader: 'js',
    }));
  },
};

await build({
  entryPoints: ['tests/unit/render/adminLinkRequests.test.tsx'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  jsx: 'automatic',
  outfile,
  external: ['react', 'react-dom', 'react-dom/server', 'react/jsx-runtime'],
  plugins: [stubNetwork],
  logLevel: 'warning',
});

const run = spawnSync(process.execPath, [outfile], { stdio: 'inherit' });
rmSync(outdir, { recursive: true, force: true });
process.exit(run.status ?? 1);
