# 02: Environment variables for the two hosts

Status: **names and purpose only. No values, and nothing set anywhere.** This list was
read from the code at commit `708e27b`: `src/lib/supabase/client.ts`, `src/lib/seo.ts`,
`src/features/auth/LoginPage.tsx`, `src/features/programs/DigitalizationContent.tsx`,
`supabase/functions/send-email/index.ts`, `supabase/functions/issue-certificate-google/index.ts`
and `.env.example`.

## The one rule

Anything named `VITE_*` is compiled into the JavaScript bundle and is readable by
anyone who opens the site. Only the project URL and the anon key belong there. The anon
key is a public key by design; row level security, the RPC grants and the two gates are
what protect the data. The `service_role` key, the mail password, the Google service
account and every key material value must never appear in a `VITE_*` variable, in
Vercel, or in the repository.

## 1. Vercel: the web application build

Set in Vercel under Project -> Settings -> Environment Variables, once for **Production**
and once for **Preview**. A change here needs a new deployment; the values are baked in
at build time and the running site keeps the old ones until it is rebuilt.

| Variable | Required | Secret | What it is for | Notes |
|---|---|---|---|---|
| `VITE_SUPABASE_URL` | yes | no | The project API URL the browser talks to. | Must be the same project whose anon key is below. If the project is paused or deleted the site still loads but every workspace call fails. |
| `VITE_SUPABASE_ANON_KEY` | yes | no (public by design) | The anonymous API key that lets the browser reach the Data API and Auth as `anon`. | Everything it can do is limited by RLS and by `EXECUTE` grants. It must never be the service role key. |
| `VITE_SITE_URL` | recommended | no | Canonical origin used for meta tags, canonical links and Open Graph URLs (`src/lib/seo.ts`). | Falls back to `https://tka-egypt.com` when unset, so a preview deployment without it advertises the production domain. |
| `VITE_WHATSAPP_PHONE` | optional | no | Digits-only international WhatsApp number used by the sign-in recovery link and by programme contact actions. | When empty, those links are hidden. No error. |

Never on Vercel: `SUPABASE_SERVICE_ROLE_KEY`, `SMTP_PASS`,
`GOOGLE_SERVICE_ACCOUNT_JSON`, `CERT_ISSUE_SCRIPT_URL`, any HMAC key.

## 2. Supabase: Edge Function secrets

Set per project, in the dashboard under Edge Functions -> Secrets, or with
`supabase secrets set --project-ref <ref> KEY=value` after `supabase link`. These are
server-side only; nothing reaches the browser.

| Function | Variable | Required | Secret | What it is for |
|---|---|---|---|---|
| `send-email`, `drain-notification-outbox` | `SMTP_HOST` | yes | no | The SMTP server both sending functions connect to. They speak implicit TLS on port 465. |
| `send-email`, `drain-notification-outbox` | `SMTP_USER` | yes | treat as secret | The username the connection authenticates as. A username, not an address: it is never used as the sender. |
| `send-email`, `drain-notification-outbox` | `SMTP_PASS` | yes | **secret** | The password that goes with `SMTP_USER` (with a hosted provider, the API key). The functions refuse to send while it is absent. |
| `send-email`, `drain-notification-outbox` | `MESSAGING_FROM_ADDRESS` | yes | no | The sender: `MAIL FROM` and the `From` header. Required, and never defaulted to `SMTP_USER`. |
| `issue-certificate-google` | `CERT_ISSUE_SCRIPT_URL` | only if the function is deployed | treat as secret | The Apps Script deployment URL the function posts to. Anyone holding it can call the script if the deployment is open, so it is a credential, not a setting. |

The four mail settings are read in one place, `supabase/functions/_shared/smtpConfig.ts`,
by both sending functions. Any one of them missing is a refusal, not a partial send: the
drain claims no row and answers `mail_not_configured`, and `send-email` answers 503.

Both functions also read `SUPABASE_URL` and the project key (`SUPABASE_ANON_KEY` for
`send-email`, `SUPABASE_SERVICE_ROLE_KEY` for the drain). The functions runtime injects
those into every function; do not set them by hand. Both functions check for their
variables at start and answer 503 "not configured" rather than failing open, so a missing
value is visible as a refusal, not as a silent success.

Deploying the functions is not part of linking the site. The site needs only the URL and
the anon key. `send-email` is the only sender and it requires a signed-in administrator,
so it stays inert until the function is deployed and its secrets exist.

## 3. The national-ID trusted path: not set, and blocked on a decision

The certificate lookup's national-ID mode needs an HMAC key. Today the database function
reads it from a database setting, `app.national_id_lookup_key`, which no migration sets.
That is why the mode answers "national id lookup is not configured" rather than working.

A11 Option A (the owner's decision, not taken yet) moves the key out of the database and
into a trusted edge function. Under that option these two names appear:

| Name | Where it would live | Secret | What it would be for | State |
|---|---|---|---|---|
| `NATIONAL_ID_HMAC_KEY` | Supabase function secret, on the national-ID function only | **secret** | The HMAC key the trusted function uses to turn a 14-digit national ID into the lookup value the database stores. | Not set. Not created. No value anywhere. |
| `app.national_id_lookup_key` | Database setting (`alter database ... set`), read by `public.public_certificate_lookup` | **secret** | What the current migration uses instead. | Not set. Under Option A this reliance is removed by a migration, so it should never be set. |

Until Emam decides, neither is set, and the national-ID mode keeps answering "not
configured". The certificate number mode is unaffected by this decision.

## 4. Listed in `.env.example` but read by nothing in this repository

`.env.example` also lists `MESSAGING_PROVIDER`, `GOOGLE_CERT_SHEET_ID`,
`GOOGLE_CERT_ISSUE_TAB`, `GOOGLE_CERT_ISSUE_SHEET_ID`, `GOOGLE_CERT_ISSUED_TAB`,
`GOOGLE_CERT_ISSUED_SHEET_ID`, `GOOGLE_CERT_DRIVE_FOLDER_ID`,
`GOOGLE_CERT_PARENT_FOLDER_ID`, `GOOGLE_CERT_TEMPLATE_SLIDES_ID`, `CERT_LOOKUP_API_URL`
and `GOOGLE_SERVICE_ACCOUNT_JSON`. No file in this repository reads them; they belong to
the Apps Script and Sheets side of certificate issuance. They are not needed to link
Vercel or Supabase, and `GOOGLE_SERVICE_ACCOUNT_JSON` is a secret if that path is ever
deployed. Leave them unset for this work.

## 5. How to set them without writing a secret down

- Vercel: the dashboard form only. Do not paste a value into a message, an issue or a
  commit.
- Supabase: the dashboard, or `supabase secrets set --project-ref <ref>` reading the
  value from your own shell. `supabase secrets set --env-file <path>` also works if the
  file is outside the repository and git-ignored.
- Local development only: `.env.local`, which is git-ignored, and `npm run dev`.
  `scripts/point-supabase-project.sh <ref> [anon-key]` writes the URL and the anon key
  into it. Nothing secret goes there.
