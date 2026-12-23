# 04: What Emam has to do personally, in order

Everything that needs his accounts, his decisions or his consent. Nothing in this
document has been done. Each step says what it needs from him, what it produces, and how
to know it worked.

Two rules for the whole list: no secret goes into a chat message, an issue or a commit,
and no gate is opened as part of linking.

## Step 0: Decisions only he can make (no action yet)

These block parts of the work below. They are decisions, not tasks.

| # | Decision | What it changes |
|---|---|---|
| D1 | **A11 option.** Option A moves the national-ID lookup key out of the database into a trusted edge function; Option B keeps the current database RPC. | Which key exists (`NATIONAL_ID_HMAC_KEY` in a function, or the `app.national_id_lookup_key` database setting), and whether a migration replaces the lookup function. Until then, national-ID search answers "not configured". |
| D2 | **When the certificate lookup gate opens** (owner decision E11). | `certificate_lookup_config.enabled`. It stays false through this work. Opening it needs E1 to E10 closed and the issuance path reviewed. |
| D3 | **When the guardian contact intake gate opens.** | `contact_requests_config.accepting`. It stays false. Opening it needs a rate-limited write path in front of the database, a staff follow-up process, and an approved retention and access policy. |
| D4 | **Host confirmation.** The repository's README and `vite.config.ts` still describe Cloudflare Pages, while `vercel.json` exists and the deployment output check names Vercel as the host. | Which host is real. This preparation assumes Vercel, per the brief. If Cloudflare Pages is still the host, the Vercel steps below are replaced and `_headers`/`_redirects` become the live rules again. |
| D5 | **Is the Google issuance path in scope now?** Apps Script, Sheets and AutoCrat. | Whether `issue-certificate-google` is deployed and `CERT_ISSUE_SCRIPT_URL` is set. The site link does not need it. |
| D6 | **Who holds the `service_role` key**, and whether it is used at all. | Correction to an earlier line in this document: migration `20261109000000` grants `service_role` all on tables, sequences and routines, and Supabase's platform default is the same. So the key does open every door in `public`, and it bypasses RLS. That is normal for a server-side key and is not a defect; the control is that it never reaches a browser, which `02-environment-variables.md` covers. What the catalogue now asserts is that no client role can act as `service_role`. |

## Step 1: Create the Supabase project

- **Needs from him:** a Supabase account, the organisation to create it under, a project
  name, a region, a database password.
- **Do:** create the project. Choose Postgres 17 if the dashboard offers it, because
  `supabase/config.toml` targets major version 17. Region: the closest to Egypt that the
  plan offers. Save the database password in his password manager, not in a message.
- **Produces:** a project ref and a database.
- **Check:** the project dashboard shows "Active", and `select 1` works from the SQL
  editor.
- **Does not:** apply any migration, create any account, send any mail.

## Step 2: Get the connection string into his own shell

- **Needs from him:** the database password from step 1.
- **Do:** Project Settings -> Database -> Connection string -> URI, password filled in.
  Export it as `DATABASE_URL` in a local terminal. Do not save it in the repository and
  do not paste it into chat.
- **Check:** `psql "$DATABASE_URL" -c 'select 1'` answers.
- **Note:** if `psql` is not installed on his machine, the alternative is to paste each
  migration file into the SQL editor in the order in `01-migration-order.md`, skipping
  the seed. That is slower and easier to get wrong; the script is the better path.

## Step 3: Apply the migrations

- **Needs from him:** `DATABASE_URL` from step 2, and the repository at `708e27b` or
  later with this preparation merged.
- **Do:**
  1. `sh scripts/apply-hosted-migrations.sh --check` and read the plan.
  2. Confirm the plan does **not** list `20261104000000_synthetic_seed_data.sql`. It
     prints that file as SKIP. If it does not appear at all, stop: the script's guard
     has stopped matching and something changed.
  3. `sh scripts/apply-hosted-migrations.sh --apply`.
- **Produces:** 31 migrations applied in order, seed excluded.
- **Check:** the script ends with "Applied 31 migrations. The seed was not applied."
- **If it stops:** the database is in a partial state and there are no down migrations.
  Recreate the project rather than repairing by hand.
- **Never:** `supabase db push` (it would apply the seed and record a history this
  repository does not keep), `scripts/bootstrap-supabase-project.sh` (seed plus five test
  logins), `database/tests/bootstrap.sql` (local role and schema stubs).

## Step 4: Run the catalogue checks

- **Needs from him:** the SQL editor on the project.
- **Do:** paste `scripts/verify-hosted-catalogue.sql` and run it.
- **Produces:** eight rows, each `PASS` or `FAIL`.
- **Check:** all eight pass. If `pgcrypto reachable as public.digest / public.hmac` fails,
  stop before opening any gate and read the note at the end of `01-migration-order.md`.
  That is a decision, not something to patch quietly.

## Step 5: Edge Function secrets (only if the functions are wanted now)

- **Needs from him:** the four SMTP settings from the mail provider's dashboard, for
  `send-email` and `drain-notification-outbox`: `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`
  and `MESSAGING_FROM_ADDRESS`; the Apps Script deployment URL if
  `issue-certificate-google` is deployed (decision D5).
- **Do:** dashboard -> Edge Functions -> Secrets, or
  `supabase secrets set --project-ref <ref> SMTP_HOST=... SMTP_USER=... SMTP_PASS=... MESSAGING_FROM_ADDRESS=...`
  with the values read from his own shell. The sender address is
  `MESSAGING_FROM_ADDRESS`, never the username: the username authenticates the
  connection and with most providers is not an address at all. `SUPABASE_URL` and the
  project key are injected by the platform; do not set them by hand.
- **Produces:** a sender that authenticates and sends from the academy's own address,
  and an issuer that can reach Apps Script.
- **Check:** deploying `send-email` and calling it without a session answers 401, not
  503. A 503 means one of the four settings is still missing.
- **Note:** this step is optional for the site link. Nothing on the public site needs it.

## Step 6: GitHub workflow permission, only if Rodaina is to push workflow files

- **Needs from him:** admin on the `SE-Emam/TKA-ERP` repository.
- **Do:** GitHub -> Settings -> Applications -> the installed GitHub App -> Configure ->
  Repository permissions -> **Workflows: Read and write**. Save.
- **Produces:** the ability to commit changes under `.github/workflows/`.
- **Why it is separate:** contents write does not cover workflow files; without this
  permission a workflow-file change is rejected even with contents write.
- **Alternative:** he pushes workflow-file changes himself and keeps the App on contents
  only.
- **Check:** a test branch with a one-line comment change in `.github/workflows/ci.yml`
  can be pushed by whoever needs it, and the CI run appears.

## Step 7: Create the Vercel project

- **Needs from him:** a Vercel account with access to the GitHub repository.
- **Do:** Add New -> Project -> import `SE-Emam/TKA-ERP`, then set:
  - Root Directory: the repository root (leave the default).
  - Framework Preset: Vite.
  - Build Command: `npm run build`.
  - Output Directory: `dist`.
  - Install Command: `npm ci`.
  - Node.js Version: 22.
- **Decision inside this step:** the repository's `npm run verify:build` also runs a
  Python script (`scripts/verify-build-output.py`). That check belongs in CI, where
  Python is guaranteed. On Vercel, `npm run build` is the safe build command unless he
  wants the Python check on every deployment and has confirmed the build image has
  Python.
- **Produces:** a project that builds the React app.
- **Check:** the first build succeeds and the deployment serves the site shell.
- **Does not:** set any environment variable yet. The build will succeed with no
  Supabase values, and the workspace pages will report the service as unavailable.

## Step 8: Set the Vercel environment variables

- **Needs from him:** the project URL and the anon key from the Supabase project
  (Project Settings -> API).
- **Do:** Project -> Settings -> Environment Variables. Add, for **Production** and for
  **Preview**:
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_ANON_KEY`
  - `VITE_SITE_URL` (recommended: the production origin)
  - `VITE_WHATSAPP_PHONE` (optional)
  Then redeploy: a Vite value is compiled in at build time, so the running deployment
  keeps the old value until it is rebuilt.
- **Produces:** a site that can reach the project.
- **Check:** the sign-in page stops saying the backend is not configured, and a
  certificate search on the deployed site shows "Certificate verification is not enabled
  yet." rather than an error.
- **Never:** put `SUPABASE_SERVICE_ROLE_KEY`, `SMTP_PASS`, the Google service
  account or any HMAC key in a `VITE_*` variable. Those are compiled into the public
  bundle.

## Step 9: Domain (optional)

- **Needs from him:** the domain's DNS control.
- **Do:** add the domain in Vercel, follow the DNS records it shows, and set
  `VITE_SITE_URL` to the final origin, then redeploy.
- **Check:** the domain serves the site and `/web/index.html` redirects to `/en`.

## Step 10: Run the verification

- **Needs from him:** `node`, the deployment URL, the project URL, the anon key.
- **Do:**
  ```sh
  node scripts/verify-hosted-link.mjs \
    --site https://<deployment> \
    --supabase https://<ref>.supabase.co \
    --anon-key <anon key>
  ```
  then re-run the catalogue SQL from step 4 if anything changed since.
- **Produces:** a pass or fail list. The script never writes.
- **Check:** exit code 0, and in a browser: open `/en/certificate`, search any value, and
  confirm the page says "Certificate verification is not enabled yet. Nothing was sent or
  stored." That is the honest closed state, not an error.

## Step 11: What stays closed after all of this

- Both gates stay closed: no certificate can be looked up, no contact request can be
  written.
- No national-ID key exists anywhere.
- No migration is applied to any project other than the one he creates.
- No real student data is in the repository or in the project.
- No mail is sent: `send-email` is deployed at most, and it requires a signed-in
  administrator.

Opening either gate is a separate decision (D2, D3) with its own prerequisites, and it
is not part of linking.
