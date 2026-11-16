#!/bin/sh
# Bootstraps a fresh Supabase project for TKA Egypt.
#
# It applies the full schema (14 migrations in order, including the synthetic
# seed), creates the five test accounts and then runs the live authorization
# matrix.
#
# Requirements:
#   DATABASE_URL            postgres connection string of the project
#                           (Supabase dashboard -> Project Settings -> Database ->
#                            Connection string, URI, password filled in)
#   SUPABASE_SERVICE_ROLE_KEY  server-side key, placed in .env.local
#
# Usage:
#   sh scripts/bootstrap-supabase-project.sh
#
# The migrations are the repository's source of truth; nothing is applied by
# hand and no schema is written in this script.
set -eu

ROOT=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT"

if [ -z "${DATABASE_URL:-}" ]; then
  printf 'DATABASE_URL is required.\n' >&2
  printf 'Get it from the Supabase dashboard: Project Settings -> Database -> Connection string (URI).\n' >&2
  exit 2
fi

if ! command -v psql >/dev/null 2>&1; then
  printf 'psql is required (PostgreSQL client).\n' >&2
  exit 2
fi

printf '1/4 Applying the migrations in order\n'
for file in supabase/migrations/*.sql; do
  printf '    %s\n' "$(basename "$file")"
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$file"
done

printf '2/4 Creating the five test accounts\n'
node scripts/create-test-accounts.mjs

printf '3/4 Deploying the certificate edge function\n'
if command -v supabase >/dev/null 2>&1 && [ -n "${SUPABASE_ACCESS_TOKEN:-}" ]; then
  supabase functions deploy issue-certificate-google --no-verify-jwt || \
    printf '    (skipped: run "supabase functions deploy issue-certificate-google" with the secrets set)\n'
else
  printf '    (skipped: set SUPABASE_ACCESS_TOKEN and run "supabase functions deploy issue-certificate-google")\n'
fi

printf '4/4 Running the live authorization matrix\n'
npm run test:rls

printf '\nBootstrap complete.\n'
printf 'Next: npm run test:e2e (the protected-workspace matrix needs a working backend).\n'
