#!/bin/sh
# Revokes anonymous EXECUTE on the legacy single-argument certificate lookup
# (remediation plan item 0.1). Idempotent; safe to re-run.
#
# Usage (needs a Supabase personal access token, scope: database):
#   SUPABASE_ACCESS_TOKEN=sbp_... sh scripts/revoke-legacy-certificate-lookup.sh
#
# Why: the hosted project still carries public_certificate_lookup(text) from
# migration 20261108000000. It has no rollout gate, no rate limit and returns
# the assessment score, so anyone holding a certificate number can read it.
# Migration 20261113000000 replaces it, but applying migrations is deferred by
# the owner, so this narrow revoke is the interim control.
set -eu

# The project comes from the local environment (or the argument), never from a
# value stored in the repository.
ROOT=$(cd "$(dirname "$0")/.." && pwd)
LOCAL_URL=""
if [ -f "$ROOT/.env.local" ]; then
  LOCAL_URL=$(sed -n 's/^VITE_SUPABASE_URL=//p' "$ROOT/.env.local" | head -1 | tr -d '"')
fi
PROJECT_URL=${SUPABASE_URL:-"$LOCAL_URL"}
PROJECT_REF=${SUPABASE_PROJECT_REF:-$(printf '%s' "$PROJECT_URL" | sed -n 's|^https://\([a-z0-9]*\)\.supabase\.co$|\1|p')}

if [ -z "${SUPABASE_ACCESS_TOKEN:-}" ]; then
  printf 'SUPABASE_ACCESS_TOKEN is required. Create one at https://supabase.com/dashboard/account/tokens\n' >&2
  exit 2
fi

STATEMENT="revoke execute on function public.public_certificate_lookup(text) from anon, authenticated;"

printf 'Target project: %s\n' "${PROJECT_URL:-$PROJECT_REF}"
printf 'Statement: %s\n\n' "$STATEMENT"

# The Management API runs this through a single-statement query endpoint.
curl --fail-with-body --silent --show-error \
  --request POST \
  --url "https://api.supabase.com/v1/projects/$PROJECT_REF/database/query" \
  --header "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
  --header 'Content-Type: application/json' \
  --data "$(printf '{"query":%s}' "$(printf '%s' "$STATEMENT" | python3 -c 'import json,sys; print(json.dumps(sys.stdin.read()))')")"

printf '\n\nNow verify with the anon key (must NOT return 200 with rows):\n'
printf '  curl -s -o /dev/null -w "%%{http_code}\\n" -X POST "%s/rest/v1/rpc/public_certificate_lookup" \\\n' "${SUPABASE_URL:-https://$PROJECT_REF.supabase.co}"
printf '    -H "apikey: $VITE_SUPABASE_ANON_KEY" -H "Authorization: Bearer $VITE_SUPABASE_ANON_KEY" \\\n'
printf '    -H "Content-Type: application/json" -d '"'"'{"p_certificate_number":"TEST"}'"'"'\n'
printf 'Expected: 401 or 403 (permission denied), NOT 200.\n'
