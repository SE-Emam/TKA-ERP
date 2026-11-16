#!/bin/sh
# Points the application at a Supabase project.
#
# Usage:
#   sh scripts/point-supabase-project.sh <project-ref> [anon-key]
#
# Example:
#   sh scripts/point-supabase-project.sh abcdefghijklmnopqrst
#
# The anon key is the client-safe public key from the project settings. If it
# is not passed, the existing value in .env.local is kept. Nothing secret is
# written: the service role key never belongs in a VITE_ variable.
#
# After running: restart the dev server and re-run the gates:
#   npm run test:rls      (live authorization matrix)
#   npm run test:e2e      (workspace matrix, needs a working backend)
set -eu

REF=${1:-}
if [ -z "$REF" ]; then
  printf 'Usage: sh scripts/point-supabase-project.sh <project-ref> [anon-key]\n' >&2
  exit 2
fi

KEY=${2:-}
ROOT=$(cd "$(dirname "$0")/.." && pwd)
LOCAL="$ROOT/.env.local"

if [ ! -f "$LOCAL" ]; then
  printf 'Creating %s\n' "$LOCAL"
  printf 'VITE_SUPABASE_URL=https://%s.supabase.co\n' "$REF" > "$LOCAL"
  if [ -n "$KEY" ]; then
    printf 'VITE_SUPABASE_ANON_KEY=%s\n' "$KEY" >> "$LOCAL"
  fi
else
  if grep -q '^VITE_SUPABASE_URL=' "$LOCAL"; then
    sed "s|^VITE_SUPABASE_URL=.*|VITE_SUPABASE_URL=https://$REF.supabase.co|" "$LOCAL" > "$LOCAL.tmp" && mv "$LOCAL.tmp" "$LOCAL"
  else
    printf 'VITE_SUPABASE_URL=https://%s.supabase.co\n' "$REF" >> "$LOCAL"
  fi
  if [ -n "$KEY" ]; then
    if grep -q '^VITE_SUPABASE_ANON_KEY=' "$LOCAL"; then
      sed "s|^VITE_SUPABASE_ANON_KEY=.*|VITE_SUPABASE_ANON_KEY=$KEY|" "$LOCAL" > "$LOCAL.tmp" && mv "$LOCAL.tmp" "$LOCAL"
    else
      printf 'VITE_SUPABASE_ANON_KEY=%s\n' "$KEY" >> "$LOCAL"
    fi
  fi
fi

printf 'Project set to https://%s.supabase.co\n' "$REF"

# Confirm the host resolves before anyone waits for a failed login.
if command -v dig >/dev/null 2>&1; then
  if dig +short "$REF.supabase.co" @1.1.1.1 | grep -q .; then
    printf 'DNS: the host resolves.\n'
  else
    printf 'DNS WARNING: %s.supabase.co does not resolve. Sign-in will fail until the project is active.\n' "$REF"
  fi
fi
