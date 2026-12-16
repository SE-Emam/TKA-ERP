# 03: Post-link verification, without changing the deployment

Status: **the scripts are prepared and were run here against the repository and a mock
host. They have not been run against a real Supabase project or a real Vercel
deployment**, because that needs Emam's accounts. What was run is listed at the bottom.

Two files:

| File | Runs where | Changes anything? |
|---|---|---|
| `scripts/verify-hosted-link.mjs` | a laptop or CI, with `node` | No. GET requests and read-only RPC calls only. |
| `scripts/verify-hosted-catalogue.sql` | the Supabase SQL editor | No. Reads the catalogue and the two gate rows. |

## Why there are two

PostgREST cannot list a database's functions. A script holding only the anon key can
confirm the signatures it already knows about, and nothing more. The full set of
anonymous-executable functions is only visible in the catalogue, so that part is a SQL
check the owner or an operator runs in the SQL editor.

## What the site and API script checks

```sh
node scripts/verify-hosted-link.mjs \
  --site https://<deployment> \
  --supabase https://<ref>.supabase.co \
  --anon-key <the public anon key>
```

`--static` runs only the repository checks and touches no network. Exit code 0 means
every check that ran passed.

| Check | What it proves | What it does not prove |
|---|---|---|
| `vercel.json` parses; every rule in `public/_headers` is repeated there with the same value | The headers Vercel will actually serve are the ones the repository intends. Vercel does not read `_headers`. | That the host served them. The next checks do that. |
| `vercel.json` declares the SPA fallback and the legacy redirects | `/en/certificate` will not 404, and old `/web/...` links still land. | That the deployed build is the one from this commit. |
| The six security headers are served on `/` and on `/en/certificate`, compared value by value with `vercel.json` | Content-Security-Policy, Referrer-Policy, Permissions-Policy, X-Content-Type-Options, X-Frame-Options and HSTS are live, not only declared. | That the policy is complete. It is the repository's policy, unchanged. |
| `/web/index.html`, `/web/certificate.html`, `/web/ar/certificate.html` answer 301/308 to the React routes | The legacy redirects are live. | Nothing else. |
| `/en/certificate` returns 200 HTML with the app shell; `/index.html` is `no-cache`; a hashed asset is `immutable` | Deep links work and caching is as declared. | That the page renders correctly in a browser. |
| The served JavaScript contains "Certificate verification is not enabled yet." | The honest not-enabled state ships in the build the host is serving. | That the visitor reaches it. The RPC check below and the browser step cover that. |
| No price pattern in the served HTML/JS/CSS: no currency code next to a number, no Arabic currency word | No price is served. The bare word "price" is not a failure; the site says "No default prices; allowed currencies are EGP, SAR and AED", which is a statement, not an amount. | That a price does not exist in the database. Nothing in the public bundle reads one. |
| No `127.0.0.1:5432x` in the served JavaScript | The build is not pointed at a local database. | Nothing else. |
| The certificate lookup refuses with "not enabled" | The certificate gate is closed on the deployed project, and the refusal is the honest one rather than a missing function or a 500. | Nothing about issuance. |
| The legacy single-argument lookup is absent | PostgREST answers 404 `PGRST202` for a signature that does not exist. A 401 "permission denied for function" is reported as a failure, because that means the function is still deployed and only revoked. | That no other legacy signature exists. The catalogue SQL covers the name. |
| `contact_requests_accepting()` returns `false` | The contact-request gate is closed. | That the insert policy behind it is correct. The catalogue SQL checks the policy and the grants. |
| An anonymous read of `contact_requests` is refused | A visitor cannot read another family's contact details back. | Nothing else. |
| An anonymous read of `programs` succeeds | The project and the anon key are wired, so a failing site is not mistaken for a closed project. | Nothing else. |
| An anonymous read of `profiles` is refused | The key in use is an anon key, not a service role key. | Nothing else. |

The script does **not** attempt the contact-request insert. A refused write is only
guaranteed refused while the gate is closed, so a probe run after someone opens the gate
would create a real request. The gate boolean is checked instead, and the policy behind
it is checked in SQL.

## What the catalogue SQL checks

Run `scripts/verify-hosted-catalogue.sql` in the Supabase SQL editor and keep the
output. Eight rows, each `PASS` or `FAIL`:

| Check | Expected |
|---|---|
| anon executable functions | exactly two: `public_certificate_lookup(p_search_mode text, p_search_value text)` and `contact_requests_accepting()` |
| legacy single-argument lookup absent | no `public.public_certificate_lookup(text)` in `pg_proc` |
| certificate lookup gate closed | `certificate_lookup_config.enabled` is false |
| contact request gate closed | `contact_requests_config.accepting` is false |
| anon table privileges within the reviewed set | select on programs/courses, insert on admissions, waitlist_requests, trainer_applications, and the contact_requests columns only |
| row level security forced on every public table | no table without `relrowsecurity` and `relforcerowsecurity` |
| pgcrypto resolves for every hashing function | every public function that calls `digest`, `hmac` or `crypt` declares the extension's schema in `search_path`, and no live definition uses a schema-qualified call. The extension's own schema is reported in the detail line and is not a pass condition. |
| service_role reach is the platform default | INFO, not PASS/FAIL: the count of public tables service_role can reach. Migration `20261109000000` grants it all on tables, sequences and routines, and Supabase's default is the same. |
| no client role can act as service_role | `anon` and `authenticated` are not members of `service_role`, and no security-definer function owned by `service_role` is executable by a client role. |

## A correction to the brief

The brief asked for "exactly one anonymous-executable function in the public schema, and
it being the gated two-argument lookup". The repository has **two** on purpose:
`public_certificate_lookup(text, text)` from migration `20261113000000`, and
`contact_requests_accepting()` from `20261223000000`, which returns one boolean and no
row data so the contact page can say honestly whether the form is open. Both are gated,
both are intentional, and both are granted in migrations that revoke `PUBLIC` first.

So the check asserts the exact reviewed pair, not a count of one. A third
anonymous-executable function is a failure.

## One known difference on Vercel

`public/_headers` and `public/_redirects` are copied into `dist/`, so the deployment
serves them as plain text at `/_headers` and `/_redirects`. They are routing
configuration, not secrets, and Vercel ignores both files. It is a cosmetic difference,
not a check failure. If it should go away, the fix is to stop copying them into the
build when the host is Vercel; that is a repository change for a later PR.

## What was actually run here

At commit `708e27b`, on 2026-12-15:

- `node --check scripts/verify-hosted-link.mjs` and `sh -n scripts/apply-hosted-migrations.sh` pass.
- `npm run build` succeeds and produces `dist/`.
- `node scripts/verify-hosted-link.mjs --static` passes all six repository checks against
  the real `vercel.json`, `public/_headers` and the real build.
- The live-site checks pass against a local mock that serves `dist/` with the headers and
  redirects copied from `vercel.json`.
- The Supabase checks were run against a local mock of PostgREST in two states: the
  healthy state (all six pass) and the broken state (gate open, legacy signature still
  present, contact requests readable). The broken state fails exactly the four checks it
  should.

Not run: anything against a real project. The catalogue SQL was not executed at all,
because there is no PostgreSQL server in this environment; it is written to be read-only
and basic, and it is the first thing to run after the migrations.
