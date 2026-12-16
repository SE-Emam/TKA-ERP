# Input paths, cross-site request forgery, sign-in limits, and RLS verification

Phase 2 of the 2026-12-16 hardening request. Everything here was established by
reading the code and the migrations, and by running the database tests and the
new RLS script against a local cluster built from this repository. No request
was sent to the hosted Supabase project or to the live site.

## 1. Input paths

Every write path goes through supabase-js, which sends PostgREST requests with
the values bound as parameters. There is no place in `src/` that builds SQL, a
filter expression or an RPC argument by string interpolation: no `.or(`,
`.filter(`, `.ilike(` or `.textSearch(` call contains a template literal, and no
code imports a Postgres client. The edge functions do the same through the
Supabase client.

| Path | Client validation | Server validation | Length limits |
|---|---|---|---|
| Sign in (`LoginPage.tsx` → Supabase Auth) | `type="email"`, `required`, and now `maxLength` 254 on the address and 72 on the password | Supabase Auth (GoTrue) owns this endpoint; it type-checks the JSON body and rejects unknown fields | 254 / 72 |
| Certificate lookup (`CertificateLookupPage.tsx` → `certificate-lookup` edge function) | `required`, and now `maxLength` 16 for a serial and 14 for a national ID | `normalizeSerial` accepts `^[0-9]{4,10}[A-Z]{0,6}$`; `normalizeNationalId` accepts exactly fourteen digits; anything else is one fixed "invalid request" | 16 / 14 |
| Guardian contact request (`ContactRequestPage.tsx` → `contact-request` edge function) | `validateContactRequest`: name 2-80 letters, phone 8-15 digits after normalising, consent required | `validateContactRequest` in the function repeats every rule, rejects non-string types, control characters and a non-UUID course id; the table repeats the name, phone and consent rules as constraints | 80 / 15 |
| Admissions (`publicPages.tsx` → `admissions` table insert) | Per-step validation before each step advances and again before submit: full name, date of birth with the programme's age range, phone, email, 14-digit national ID, address, country | Postgres column types plus RLS: `admissions_insert_own` requires `applicant_user_id = auth.uid()`, `submitted_by` the same, and the row's status and kind come from server defaults, not from the client | see finding 1 |

Wrong types are refused everywhere: the edge functions check `typeof` before
they use a value, `contact-request` refuses arrays and non-objects outright, and
the certificate function refuses a non-string serial or national ID.

### Update 2026-12-16 (after the admissions patch merged)

The admissions write path was rewritten by 6f1bcaf: the family's details now go
to the `admissions-submit` edge function, which seals the applicant data
server-side, and the gate is `public.admissions_accepting()`, closed by default.
Three things here changed to match, and none of them loosened anything:

- The function returns only two human sentences (unavailable, closed), both
  fixed and localized; every other refusal is a code with no message, so the
  client falls through to its generic copy. Nothing raw reaches a family.
- `admissions_config` was created with RLS enabled but not forced, the only
  public table without the force flag. `20261233030000_admissions_config_force_rls.sql`
  restores the invariant; anon holds no grant on that table either way.
- `admissions_accepting()` is a third anon-executable function, and
  20261233000000 had already removed the anon grant from
  `public_certificate_lookup`. The catalogue check now expects exactly the two
  gate readers, `contact_requests_accepting()` and `admissions_accepting()`.

### Finding 1: the admissions wizard collects personal data and then discards it

The public admissions wizard asks for the student's full name, date of birth,
guardian phone, WhatsApp number, national ID, address and email, validates all
of them, and then inserts only four columns:

```
{ kind: 'student_course', course_id, applicant_user_id: user.id, submitted_by: user.id }
```

`src/app/publicPages.tsx` has no other insert and no other write. So none of
that personal data reaches the database, the log or the network, which means
this form is not a leakage path. But it also means the academy never receives
what the family was asked to type, and the page beside the form says the data is
"encrypted and secured" while nothing is kept at all.

(This was true at the time of writing; the merged admissions patch now sends the
details to the edge function, which is the first of the two options below.)

I have not changed this. Two things are needed and both are the owner's call:
either the wizard stops asking for details it does not store, or the details are
stored properly (the national ID through the existing trusted path in
`docs/key-rotation-national-id.md`, not as plaintext). Until one of those
happens, a family that submits believes the academy holds a national ID and an
address that it does not.

## 2. Cross-site request forgery

There is no cookie in this application. A search for `document.cookie`,
`Set-Cookie` and `credentials: 'include'` across `src/` and `supabase/functions/`
returns nothing. Supabase Auth keeps the session in `localStorage` and every
request carries it as an `Authorization: Bearer` header, which a browser never
attaches on its own.

That settles the position: an attacker's page cannot make an authenticated
request on a signed-in user's behalf, because it cannot read the token and the
browser will not add it. The classic CSRF defences (a CSRF token, a
double-submit cookie, `SameSite`) have nothing to protect here.

What the localStorage choice does cost: any script that runs on the origin can
read the token, so an XSS becomes a full session takeover. That is why the CSP
has no `unsafe-inline` and no `unsafe-eval` for scripts, and why the one
`dangerouslySetInnerHTML` sink was removed rather than left in place (section 3).

The two public POST endpoints (`certificate-lookup`, `contact-request`) accept no
session at all. A third-party page can call them, which is spam pressure on the
intake, not CSRF: the intake gate is closed, the per-source counter limits each
caller, and the certificate endpoint refuses over its limit before any lookup.

## 3. Cross-site scripting

`src/` now contains no `dangerouslySetInnerHTML` and no `innerHTML` assignment.

The one that existed was `TeIcon` in `src/app/publicPages.tsx`. The value was
`TE_ICONS[name]`, a module-local map of SVG path strings, and the only caller
passed `axis.icon` from a module-level constant, so it was never reachable from
input, from a URL or from an API response. It was still a sink: one refactor that
passes a database or translation value into that prop would have turned it into
markup. It now renders React elements from the same map, the markup is identical,
and `.github/workflows/ci.yml` fails the build if a raw HTML sink is added back to
`src/`.

Certificate fields, student names and programme titles are rendered as text, so
React escapes them. `document_url` goes through `safeDocumentUrl`, which allows
only https links.

## 4. Sign-in limits and lockout

Two layers, and it matters which one is which.

**In the browser (shipped here).** `src/lib/loginThrottle.ts` paces the form. The
first two failures cost nothing, the third waits one second, and the wait grows
to fifteen seconds; from the fifth consecutive failure a cooldown starts at
thirty seconds and grows to five minutes, capped there. A successful sign-in
clears the record, and a run of failures that goes quiet for fifteen minutes
stops counting. The form shows the wait in the visitor's language and disables
the button with the remaining seconds on it. Nobody is ever locked out
permanently, and the stored timestamps are clamped so a hand-edited value cannot
lock a visitor out either.

This is a courtesy control, not a security control: anyone can clear
localStorage or call the auth endpoint directly. The real limit is the server's.

**On the server (Rodaina applies, in the Supabase dashboard).** I cannot read the
current values without sending a request to the project, which is excluded, so
these are the settings to check with the value I recommend. Dashboard labels
move between versions, so match by description:

| Setting (Authentication → Rate limits / Sessions) | Recommended | Why |
|---|---|---|
| Sign in / sign up attempts per IP | the lowest the plan allows, 30 per hour if it is offered | A password guess from one address is cheap to stop; a real family signs in a few times a week |
| Token refresh per IP | leave at the default | The site refreshes quietly in the background |
| Password minimum length | 12 | Nothing in the UI sets passwords except the academy |
| Email confirmation for new sign-ups | on, if self sign-up is ever enabled; it is not enabled today | Accounts are created by the academy |
| Leaked password protection | on, when the plan offers it | Refuses a password that appears in a public breach |
| JWT expiry | 3600 seconds | An hour is enough for a class session |
| Refresh token rotation and reuse detection | on | A stolen refresh token stops working when it is reused |
| CAPTCHA | off while sign-up is closed | It would only add friction to the login page |

Nothing in the interface can lock a real user out permanently, by design: the
longest wait is five minutes and it expires on its own.

## 5. Generic error messages

Every user-facing failure is a fixed sentence:

- Sign in: "Invalid login credentials" becomes one generic sentence; every other
  backend string goes through `humanizeErrorMessage`, whose last resort is
  "Unable to complete the operation". The form never says whether an address
  exists. There is no sign-up and no password-reset form to leak it either:
  recovery is a WhatsApp link to the administration.
- Certificate lookup: a throttled caller, an unknown value and an invalid value
  each get a fixed message; a serial lookup that finds nothing says the
  certificate was not found, which reveals nothing because serials are printed
  on the certificate itself.
- Contact request: every refusal is the same "invalid request".
- Staff screens: the same `humanizeErrorMessage` mapping.

## 6. RLS verification

`scripts/verify-rls.sql` is the script Rodaina runs. It reads only the catalogue
(`pg_class`, `pg_policy`, `pg_roles`) and the ACL functions, sends no application
query and changes nothing. Paste it into the SQL editor of the project and read
the rows.

It asserts five things:

| Check | What a FAIL means |
|---|---|
| F1 RLS enabled and forced on every public table | A table without RLS is readable through the anon key by anyone with the bundle |
| F2 anon policies are exactly the three reviewed ones | An extra anon policy is a new public surface; a missing one means the site cannot do something it needs |
| F3 no policy applies to PUBLIC | A PUBLIC policy silently covers every role, including future ones |
| F4 no unconditional anon or PUBLIC policy | `USING (true)` for anon is a public table |
| F5 anon writes only to the four intake tables | A grant outside the intake set lets anyone with the bundle write |

State at the time of writing, measured on a local cluster built from this
repository's migrations:

- 36 public tables, every one with `relrowsecurity` and `relforcerowsecurity` set.
- 138 policies, all naming their roles; none applies to PUBLIC.
- The anon surface is exactly three policies: SELECT on `programs` and `courses`
  where `published`, and INSERT on `contact_requests` while
  `contact_requests_accepting()` is true, with `status = 'new'` and consent.
- Five tables have no policy at all and are therefore deny-all for every client
  role: `certificate_lookup_config`, `certificate_lookup_throttle`,
  `certificate_lookup_source_throttle`, `contact_request_source_throttle`,
  `legacy_certificates`. Each is reached only by a security-definer function or
  by the server key.
- `scripts/verify-hosted-catalogue.sql` covers the neighbouring questions: which
  functions anon may execute (two), that the gates are closed, and that no client
  role can act as `service_role`.

Negative controls were run on a local cluster: dropping RLS on `profiles`, adding
an anon policy on `payments`, adding a PUBLIC policy on `lessons`, and granting
`delete` on `dues` to anon each turned the matching check to FAIL and named the
object.
