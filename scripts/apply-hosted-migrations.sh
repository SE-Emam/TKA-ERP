#!/bin/sh
# Applies the TKA-ERP migrations to a hosted Supabase database, in order.
#
# The synthetic seed migration is never applied. This script is the only applier
# in the repository that excludes it; scripts/bootstrap-supabase-project.sh and
# `supabase db push` both run the whole directory.
#
# Usage:
#   export DATABASE_URL='postgresql://postgres:<password>@db.<ref>.supabase.co:5432/postgres'
#   sh scripts/apply-hosted-migrations.sh --check     # plan only, touches nothing
#   sh scripts/apply-hosted-migrations.sh --apply     # applies, stops at first error
#
# Options:
#   --check             print the plan and the preflight result, change nothing
#   --apply             apply the files
#   --allow-non-empty   skip the empty-schema guard (a second, deliberate run)
#
# Nothing here writes a secret: the connection string stays in the environment.
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"

MIGRATIONS_DIR="supabase/migrations"
SEED="20261104000000_synthetic_seed_data.sql"

MODE=""
ALLOW_NON_EMPTY=0

for arg in "$@"; do
  case "$arg" in
    --check) MODE="check" ;;
    --apply) MODE="apply" ;;
    --allow-non-empty) ALLOW_NON_EMPTY=1 ;;
    -h|--help)
      sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      printf 'Unknown argument: %s\n' "$arg" >&2
      exit 2
      ;;
  esac
done

if [ -z "$MODE" ]; then
  printf 'Choose --check (plan only) or --apply.\n' >&2
  exit 2
fi

if [ ! -d "$MIGRATIONS_DIR" ]; then
  printf 'Missing directory: %s\n' "$MIGRATIONS_DIR" >&2
  exit 2
fi

# The seed must exist. If it does not, the exclusion below stopped matching and
# this script would apply the whole directory, seed included.
if [ ! -f "$MIGRATIONS_DIR/$SEED" ]; then
  printf 'Refusing to run: %s not found.\n' "$MIGRATIONS_DIR/$SEED" >&2
  printf 'The seed exclusion no longer matches the directory. Review this script before applying anything.\n' >&2
  exit 2
fi

PLAN=$(ls "$MIGRATIONS_DIR"/*.sql | sed "s|^$MIGRATIONS_DIR/||")
COUNT=$(printf '%s\n' "$PLAN" | wc -l | tr -d ' ')
APPLY_COUNT=$((COUNT - 1))

printf 'Repository: %s\n' "$ROOT"
printf 'Migrations in directory: %s\n' "$COUNT"
printf 'Migrations to apply:     %s (seed excluded)\n\n' "$APPLY_COUNT"

n=0
for file in $PLAN; do
  case "$file" in
    "$SEED")
      printf '  SKIP  %s  (synthetic seed, never applied to a hosted project)\n' "$file"
      continue
      ;;
    [0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]_*.sql) ;;
    *)
      printf 'Refusing to run: %s does not look like a migration (14-digit timestamp + name).\n' "$file" >&2
      exit 2
      ;;
  esac
  n=$((n + 1))
  printf '  %3d   %s\n' "$n" "$file"
done

printf '\n'

if [ "$MODE" = "check" ]; then
  printf 'Plan only. Nothing was applied.\n'
  printf 'To apply: export DATABASE_URL and run this script with --apply.\n'
  exit 0
fi

if [ -z "${DATABASE_URL:-}" ]; then
  printf 'DATABASE_URL is required to apply.\n' >&2
  printf 'Get it from the Supabase dashboard: Project Settings -> Database -> Connection string (URI).\n' >&2
  exit 2
fi

if ! command -v psql >/dev/null 2>&1; then
  printf 'psql is required (PostgreSQL client).\n' >&2
  exit 2
fi

printf 'Connecting...\n'
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -t -c 'select 1' >/dev/null

if [ "$ALLOW_NON_EMPTY" -ne 1 ]; then
  EXISTING=$(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -t -A -c \
    "select count(*) from information_schema.tables where table_schema = 'public'")
  if [ "$EXISTING" != "0" ]; then
    printf 'Refusing to apply: public already has %s tables.\n' "$EXISTING" >&2
    printf 'This script is for a fresh project. Pass --allow-non-empty only when you mean it.\n' >&2
    exit 2
  fi
fi

printf 'Applying %s migrations...\n' "$APPLY_COUNT"

n=0
for file in $PLAN; do
  case "$file" in
    "$SEED") continue ;;
  esac
  n=$((n + 1))
  printf '  [%s/%s] %s\n' "$n" "$APPLY_COUNT" "$file"
  if ! psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$MIGRATIONS_DIR/$file"; then
    printf '\nSTOPPED at %s.\n' "$file" >&2
    printf 'The database is now in a partial state. There are no down migrations in this repository.\n' >&2
    printf 'Recreate the project rather than patching it by hand, and check nothing later was applied.\n' >&2
    exit 1
  fi
done

printf '\nApplied %s migrations. The seed was not applied.\n' "$APPLY_COUNT"
printf 'Next: run scripts/verify-hosted-catalogue.sql in the SQL editor and keep the output.\n'
printf 'Do not run `supabase db push` against this project: it would try to apply the whole directory again.\n'
