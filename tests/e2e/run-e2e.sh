#!/bin/sh
# Runs the e2e suite against a throwaway server, then shuts it down.
#
# The public suites need no backend: they assert the honest states a build
# without VITE_SUPABASE_* credentials serves (a closed registration gate, an
# unavailable certificate service). The workspace matrix is the one suite that
# needs the synthetic accounts, so it runs only when TKA_TEST_PASSWORD is set;
# set E2E_REQUIRE_MATRIX=1 (the CI backend job does) to turn its absence into a
# failure instead of a loud skip.
#
# The inventory check runs first and needs nothing: it fails when a workspace
# page exists that the matrix does not cover.
#
# Usage: PYTHON=<interpreter with playwright> sh tests/e2e/run-e2e.sh [port]
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
PORT=${1:-5177}
PYTHON=${PYTHON:-python3}

cd "$ROOT"

"$PYTHON" tests/e2e/workspace-matrix.py --plan

exec "$PYTHON" scripts/with_server.py \
  --server "npm run dev -- --port $PORT --strictPort --host 127.0.0.1" \
  --port "$PORT" \
  --timeout 120 \
  -- sh -c "BASE_URL=http://127.0.0.1:$PORT $PYTHON tests/e2e/public-journeys.py \
    && BASE_URL=http://127.0.0.1:$PORT $PYTHON tests/e2e/admissions-flow.py \
    && node tests/contrast-audit.mjs http://127.0.0.1:$PORT \
    && if [ -n \"\${TKA_TEST_PASSWORD:-}\" ]; then \
         BASE_URL=http://127.0.0.1:$PORT $PYTHON tests/e2e/workspace-matrix.py; \
       elif [ -n \"\${E2E_REQUIRE_MATRIX:-}\" ]; then \
         echo 'E2E_REQUIRE_MATRIX is set but TKA_TEST_PASSWORD is not: the workspace matrix cannot run.' >&2; exit 1; \
       else \
         echo 'SKIPPED: the workspace matrix needs the synthetic accounts (TKA_TEST_PASSWORD).' \
              'The public journeys, the admissions flow and the contrast audit above cover this build.'; \
       fi"
