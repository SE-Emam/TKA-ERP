"""Verifies revocation of the legacy certificate lookup (plan item 0.1).

Exits 0 only when the anonymous role can no longer execute the legacy
single-argument RPC. Run after scripts/revoke-legacy-certificate-lookup.sh.

    python3 scripts/verify-legacy-lookup-revoked.py
"""
import json
import os
import sys
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENV_LOCAL = os.path.join(ROOT, ".env.local")


def local_env_values():
    values = {}
    if os.path.exists(ENV_LOCAL):
        for line in open(ENV_LOCAL, encoding="utf-8"):
            if "=" in line and not line.strip().startswith("#"):
                key, _, value = line.partition("=")
                values[key.strip()] = value.strip().strip('"').strip("'")
    return values


LOCAL = local_env_values()
URL = os.environ.get("SUPABASE_URL", LOCAL.get("VITE_SUPABASE_URL", "")).rstrip("/")
KEY = os.environ.get("SUPABASE_ANON_KEY", "").strip() or LOCAL.get("VITE_SUPABASE_ANON_KEY", "")

if not URL:
    print("FAIL: no project URL available (set SUPABASE_URL or VITE_SUPABASE_URL in .env.local)")
    sys.exit(2)

if not KEY:
    print("FAIL: no anon key available (set SUPABASE_ANON_KEY or VITE_SUPABASE_ANON_KEY)")
    sys.exit(2)

request = urllib.request.Request(
    URL + "/rest/v1/rpc/public_certificate_lookup",
    data=json.dumps({"p_certificate_number": "VERIFY-REVOKED"}).encode(),
    headers={"apikey": KEY, "Authorization": "Bearer " + KEY, "Content-Type": "application/json"},
    method="POST",
)

try:
    with urllib.request.urlopen(request, timeout=20) as response:
        status, body = response.status, response.read()[:200]
except urllib.error.HTTPError as error:
    status, body = error.code, error.read()[:200]
except urllib.error.URLError as error:
    print(f"FAIL: the project host is unreachable ({error.reason}).")
    print("The lookup cannot be verified until the Supabase project resolves.")
    sys.exit(1)

if status == 200:
    print(f"FAIL: legacy lookup still executable anonymously — HTTP {status} {body!r}")
    print("Run scripts/revoke-legacy-certificate-lookup.sh first.")
    sys.exit(1)

print(f"PASS: legacy lookup is no longer executable anonymously — HTTP {status} {body!r}")
