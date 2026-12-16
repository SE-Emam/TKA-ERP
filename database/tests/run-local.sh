#!/bin/sh
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
TMP="${TKA_PG_TEST_DIR:-$ROOT/.agent04-postgres-test}"

for tool in initdb pg_ctl createdb psql python3; do
  command -v "$tool" >/dev/null 2>&1 || {
    printf 'Missing required local tool: %s\n' "$tool" >&2
    exit 127
  }
done

if [ -e "$TMP" ]; then
  printf 'Refusing to overwrite existing test directory: %s\n' "$TMP" >&2
  exit 2
fi
mkdir -p "$TMP"
cleanup() {
  if [ -d "$TMP/data" ]; then
    pg_ctl -D "$TMP/data" -m immediate stop >/dev/null 2>&1 || true
  fi
  rm -rf "$TMP"
}
trap cleanup EXIT HUP INT TERM

PORT=$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1]); s.close()')
initdb -D "$TMP/data" -A trust --no-locale -E UTF8
pg_ctl -D "$TMP/data" -l "$TMP/postgres.log" -o "-F -p $PORT -k $TMP" start
createdb -h "$TMP" -p "$PORT" tka_agent04_test

PSQL="psql -X -h $TMP -p $PORT -U $(id -un) -d tka_agent04_test -v ON_ERROR_STOP=1"
$PSQL -f "$ROOT/database/tests/bootstrap.sql"
for migration in "$ROOT"/supabase/migrations/*.sql; do
  printf 'Applying %s\n' "${migration#"$ROOT/"}"
  $PSQL -f "$migration"
done
# The synthetic seed lives outside the migrations directory so a hosted
# `supabase db push` can never create the test logins. It is applied here, after
# the migrations and before the tests, and only with an explicit opt-in.
printf 'Applying %s\n' "database/seed/20261104000000_synthetic_seed_data.sql"
PGOPTIONS='-c tka.allow_synthetic_seed=on' $PSQL -f "$ROOT/database/seed/20261104000000_synthetic_seed_data.sql"

$PSQL -f "$ROOT/database/tests/assessment_approval_scope.sql"
$PSQL -f "$ROOT/database/tests/verification.sql"
$PSQL -f "$ROOT/database/tests/certificate_lookup.sql"
$PSQL -f "$ROOT/database/tests/security_hardening.sql"
$PSQL -f "$ROOT/database/tests/rpc_happy_path.sql"
$PSQL -f "$ROOT/database/tests/supervisor_capabilities.sql"
$PSQL -f "$ROOT/database/tests/role_revocation.sql"
$PSQL -f "$ROOT/database/tests/contact_requests.sql"

# Two independent sessions race to pay the same synthetic due. The unique due
# constraint is the final database guard even before a trusted payment RPC exists.
payment_sql_template="begin; select pg_sleep(0.25); insert into public.payments (id, due_id, amount_minor, currency, method, paid_at, collected_by, idempotency_key) values ('c0000000-0000-0000-0000-00000000000%s', 'b0000000-0000-0000-0000-000000000002', 10000, 'EGP', 'instapay', now(), '00000000-0000-0000-0000-000000000005', 'synthetic-payment-race-%s'); commit;"
payment_sql_1=$(printf "$payment_sql_template" 2 1)
payment_sql_2=$(printf "$payment_sql_template" 3 2)
$PSQL -c "$payment_sql_1" >"$TMP/payment-1.out" 2>&1 &
payment_pid_1=$!
$PSQL -c "$payment_sql_2" >"$TMP/payment-2.out" 2>&1 &
payment_pid_2=$!
payment_successes=0
payment_failures=0
if wait "$payment_pid_1"; then payment_successes=$((payment_successes + 1)); else payment_failures=$((payment_failures + 1)); fi
if wait "$payment_pid_2"; then payment_successes=$((payment_successes + 1)); else payment_failures=$((payment_failures + 1)); fi
if [ "$payment_successes" -ne 1 ] || [ "$payment_failures" -ne 1 ]; then
  printf 'FAIL: concurrent payment race had %s successes and %s failures\n' "$payment_successes" "$payment_failures" >&2
  cat "$TMP/payment-1.out" "$TMP/payment-2.out" >&2
  exit 1
fi
payment_count=$($PSQL -Atc "select count(*) from public.payments where due_id = 'b0000000-0000-0000-0000-000000000002'")
[ "$payment_count" = "1" ]
printf 'PASS: concurrent payment race produced exactly one payment\n'

if $PSQL -c "set role anon; select * from public.profiles;" >"$TMP/anon.out" 2>&1; then
  printf 'FAIL: anon unexpectedly queried public.profiles\n' >&2
  exit 1
fi
printf 'PASS: anon direct query denied\n'

for table in payments attendance_records audit_events; do
  if $PSQL -c "set role authenticated; insert into public.$table default values;" >"$TMP/auth-$table.out" 2>&1; then
    printf 'FAIL: authenticated unexpectedly inserted into public.%s\n' "$table" >&2
    exit 1
  fi
  printf 'PASS: authenticated direct %s insert denied\n' "$table"
done

# Every other SQL file under database/tests is a self-contained case that runs
# inside a transaction and rolls back. They are discovered rather than listed, so
# adding a regression test does not mean editing this script. The files run above
# keep their original order: certificate_lookup.sql depends on state that
# verification.sql leaves behind. Each file therefore runs exactly once.
for test_file in "$ROOT"/database/tests/*.sql; do
  case "$test_file" in
    */bootstrap.sql|*/assessment_approval_scope.sql|*/verification.sql|*/certificate_lookup.sql|*/security_hardening.sql|*/rpc_happy_path.sql|*/supervisor_capabilities.sql|*/role_revocation.sql|*/contact_requests.sql) continue ;;
  esac
  printf 'Running %s\n' "${test_file#"$ROOT/"}"
  $PSQL -f "$test_file"
done

printf 'PASS: migration, synthetic integrity tests, immutability, RLS and privilege verification\n'
