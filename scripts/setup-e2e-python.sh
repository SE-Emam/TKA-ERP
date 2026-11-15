#!/bin/sh
# Recreates the Python e2e environment (Playwright) after a machine clean-up.
#
# The e2e suites (tests/e2e/public-journeys.py, tests/workspace-content-check.py,
# tests/e2e/workspace-matrix.py) need Python + Playwright. Chromium binaries are
# shared with the npm playwright dependency via ~/Library/Caches/ms-playwright,
# so no browser download is needed when the versions match.
#
# Usage: sh scripts/setup-e2e-python.sh
# Then:  PYTHON=$TKA_E2E_PYTHON npm run test:e2e
set -eu

VENV=${TKA_E2E_VENV:-/private/var/folders/78/ggfty0h91k797r7nkl3qmdf80000gn/T/opencode/pw-venv}
VERSION=${TKA_E2E_PLAYWRIGHT_VERSION:-1.60.0}

python3 -m venv "$VENV"
"$VENV/bin/pip" install --quiet "playwright==$VERSION"
"$VENV/bin/python" -c "import playwright; print('playwright', playwright.__version__ if hasattr(playwright, '__version__') else 'ok')"
printf 'Venv ready at %s\nRun: PYTHON=%s/bin/python npm run test:e2e\n' "$VENV" "$VENV"
