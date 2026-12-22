// Runs the rendered-state test for the guardian's additional-link panel.
//
// The panel's network module is replaced with a stub: this test is about the
// states the panel draws, not about Supabase, and importing the client would
// need environment variables.
//
// Run with: node tests/unit/guardianAdditionalLinkRender.test.mjs
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const outdir = mkdtempSync(join(process.cwd(), '.guardian-link-render-'));
const outfile = join(outdir, 'guardianAdditionalLink.mjs');

const stubNetwork = {
  name: 'stub-network',
  setup(build) {
    build.onResolve({ filter: /\/guardianLinkRequests$/ }, (args) => ({ path: args.path, namespace: 'stub' }));
    build.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
      contents: 'export const readOwnLinkRequests = async () => ({ data: null, error: null });\nexport const requestAdditionalLink = async () => ({ data: null, error: null });\n',
      loader: 'js',
    }));
  },
};

await build({
  entryPoints: ['tests/unit/render/guardianAdditionalLink.test.tsx'],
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
