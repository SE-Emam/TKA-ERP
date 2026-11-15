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

URL = os.environ.get("SUPABASE_URL", "https://kkxqomcxiwbtswltcsdw.supabase.co")
KEY = os.environ.get("SUPABASE_ANON_KEY", "").strip()

if not KEY:
    # Fall back to the public anon key already used by the browser build.
    env_local = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env.local")
    if os.path.exists(env_local):
        for line in open(env_local, encoding="utf-8"):
            if line.startswith("VITE_SUPABASE_ANON_KEY="):
                KEY = line.split("=", 1)[1].strip().strip('"')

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

if status == 200:
    print(f"FAIL: legacy lookup still executable anonymously — HTTP {status} {body!r}")
    print("Run scripts/revoke-legacy-certificate-lookup.sh first.")
    sys.exit(1)

print(f"PASS: legacy lookup is no longer executable anonymously — HTTP {status} {body!r}")
