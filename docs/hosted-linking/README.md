# Hosted linking preparation (Supabase + Vercel)

Everything here that can be prepared without Emam's accounts, passwords or consent.
Nothing here has been linked, deployed or applied. No project was created, no hosted call
was made, and no secret was written anywhere.

Read from the repository at commit `708e27b` (main, 2026-12-15), not from a plan document.

## The deliverables

| # | File | What it is |
|---|---|---|
| 1 | `01-migration-order.md` and `scripts/apply-hosted-migrations.sh` | The real migration order (32 files read from the directory), the dependency notes, and the only applier in the repository that excludes the synthetic seed. |
| 2 | `02-environment-variables.md` | Every variable for both hosts: what it is for, where it must be set, whether it is a secret. Names and purpose only, no values. |
| 3 | `03-verification-checklist.md`, `scripts/verify-hosted-link.mjs`, `scripts/verify-hosted-catalogue.sql` | A read-only check of a deployed site and project: headers and redirects as served, the honest not-enabled certificate state, the anonymous function set, both gates closed, no prices in the served output. |
| 4 | `04-emam-steps.md` | What Emam has to do personally, in order, each step with what it needs from him. |
| 5 | `05-registration-activation.md` | Turning registration on: the five migrations in order, the five functions, every secret that must exist, the bucket check, the synthetic-student verification, the nightly-scheduler decision, and the one line that opens the gate. |

## Ground rules these documents keep

- The synthetic seed migration is never applied to a hosted project. It is called out in
  `01`, guarded in the script, and repeated in `04`.
- No price, no secret and no real student data appears in any of these files.
- Age-related content is untouched. This work adds files; it changes no existing file.
- Nothing was merged, deployed or applied. The gates stay closed.

## Two things that differ from the brief

1. **The anonymous function count is two, not one.** `public_certificate_lookup(text, text)`
   and `contact_requests_accepting()`, both gated, both granted in migrations that revoke
   `PUBLIC` first. `03` explains why and asserts the exact pair.
2. **The seed is inside the migrations directory**, so `supabase db push` and
   `scripts/bootstrap-supabase-project.sh` would both run it against a hosted project.
   Neither may be used; `01` lists the three scripts that must not be pointed at a
   hosted project and why.

## Two things to check before anyone trusts this

1. `pgcrypto` may not resolve as `public.digest` / `public.hmac` on a hosted project. The
   catalogue SQL checks it; `01` explains the consequence and the two possible fixes.
   Nothing was patched, because which fix to take is a decision.
2. The README and `vite.config.ts` still describe Cloudflare Pages while `vercel.json`
   exists. This preparation assumes Vercel. If that assumption is wrong, the Vercel
   steps are replaced and `_headers` / `_redirects` become the live rules again.

## What was actually run here

- `npm run build` at `708e27b`: succeeds.
- `node scripts/verify-hosted-link.mjs --static`: all six repository checks pass against
  the real `vercel.json`, `public/_headers` and the real build.
- The live-site and Supabase checks were run against local mocks, in a healthy state and
  in a deliberately broken state; the broken state fails the four checks it should.
- `sh -n` on the applier and `node --check` on the script pass.
- The applier's `--check` mode prints the real 31-file plan with the seed marked SKIP.

Not run: any migration, any hosted call, and the catalogue SQL (there is no PostgreSQL
server in the preparation environment).
