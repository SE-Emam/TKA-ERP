#!/bin/sh
# Runs the e2e suite against a throwaway dev server, then shuts it down.
# Usage: PYTHON=<interpreter with playwright> sh tests/e2e/run-e2e.sh [port]
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
PORT=${1:-5177}
PYTHON=${PYTHON:-python3}

cd "$ROOT"
exec "$PYTHON" scripts/with_server.py \
  --server "npm run dev -- --port $PORT --strictPort --host 127.0.0.1" \
  --port "$PORT" \
  --timeout 120 \
  -- sh -c "BASE_URL=http://127.0.0.1:$PORT $PYTHON tests/e2e/public-journeys.py \
    && BASE_URL=http://127.0.0.1:$PORT $PYTHON tests/workspace-content-check.py \
    && BASE_URL=http://127.0.0.1:$PORT $PYTHON tests/e2e/admissions-flow.py \
    && node tests/contrast-audit.mjs http://127.0.0.1:$PORT \
    && BASE_URL=http://127.0.0.1:$PORT $PYTHON tests/e2e/workspace-matrix.py"
