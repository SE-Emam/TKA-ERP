# Security headers, the published bundle, and what is deliberately not done

Written 2026-12-16 for the live site at `tka-egypt.com` (Vercel). Two things live
here: the response headers the site sends, and the rule that no server-side
secret ever reaches a browser. Both are enforced by files in this repository, not
by memory: the headers are in `vercel.json`, the only place they are declared
(`public/_headers` was removed on 2026-12-19 because Vercel never read it), and
the bundle rule is a build check in `scripts/verify-build-output.py` that CI runs
through `npm run verify:build`.

## Headers

| Header | Value | Why |
|---|---|---|
| Content-Security-Policy | see below | Stops injected script from running, and stops the page from loading or sending data to hosts we did not choose. |
| Strict-Transport-Security | `max-age=31536000; includeSubDomains` | One year of HTTPS only, subdomains included. |
| X-Frame-Options | `DENY` | The site may not be framed. `frame-ancestors 'none'` in the CSP says the same to modern browsers. |
| X-Content-Type-Options | `nosniff` | A browser may not guess a different type for a response than the one we send. |
| Referrer-Policy | `strict-origin-when-cross-origin` | A link out to WhatsApp or Facebook receives the origin only, never the full path. |
| Permissions-Policy | camera, microphone, geolocation, payment, usb, serial, hid, midi, display-capture, screen-wake-lock, gyroscope, accelerometer, magnetometer, browsing-topics: all empty | The site uses none of them. Empty means no page on the origin may ask, including a page that gets injected. |
| Cross-Origin-Opener-Policy | `same-origin-allow-popups` | A page from another origin that we opened cannot reach into this window through `window.opener`. Popups we open ourselves keep working. |
| Cross-Origin-Resource-Policy | `same-origin` | Other sites may not load our files as their own resources. |
| X-Permitted-Cross-Domain-Policies | `none` | No cross-domain policy file is allowed to widen access to our content. |

The policy itself:

```
default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none';
form-action 'self';
img-src 'self' data: https://titldgxwiinqnlpkasbe.supabase.co;
font-src 'self' data:;
style-src 'self' 'unsafe-inline'; script-src 'self'; script-src-attr 'none';
worker-src 'none'; manifest-src 'self';
connect-src 'self' https://*.supabase.co https://*.supabase.in
  wss://*.supabase.co wss://*.supabase.in;
frame-src https://teams.microsoft.com https://*.teams.microsoft.com;
upgrade-insecure-requests
```

What changed on 2026-12-16 and why:

- `img-src` was `'self' data: https:`, which allows an image from any HTTPS host.
  It is now `'self' data: https://titldgxwiinqnlpkasbe.supabase.co`. The academy
  photographs live in the public `academy-photos` Storage bucket on the project
  origin, so that one origin is named explicitly and every other HTTPS host is
  refused. An image is a valid way to send data out, and naming the one host the
  site actually uses closes that channel without taking the photographs down.
- `script-src-attr 'none'` was added. No page uses an HTML event attribute
  (`onclick="..."`), and React attaches listeners in code, so nothing breaks.
- `worker-src 'none'` was added: there is no service worker and no web worker.
- `media-src` is deliberately **not** part of this change. The gallery/video
  patch owns that directive and will authorise the Storage origin
  `https://titldgxwiinqnlpkasbe.supabase.co` for the student reels. Until that
  lands, media falls back to `default-src 'self'`, so nothing external plays,
  which costs nothing today because the reel list is empty. Two patches adding
  the same directive to the same file would collide, so this one leaves the
  directive alone in both directions: it neither adds nor removes it. The build
  check applies the same rules to `media-src` the moment it exists, so the
  gallery patch cannot introduce a wildcard either.
- `manifest-src 'self'` was added for completeness. There is no manifest today.
- COOP, CORP and `X-Permitted-Cross-Domain-Policies` were absent and are now
  sent.
- `Permissions-Policy` grew from four features to fourteen. The extra ten are
  sensors and capture surfaces the site never uses.

What was deliberately left alone:

- `style-src 'unsafe-inline'`. React writes `style={{...}}` attributes in
  several components, and a browser cannot apply those without this keyword.
  Removing it needs those components rewritten to classes first.
- `Strict-Transport-Security` without `preload`. Preload is a submission to
  browser vendors and a promise that every current and future subdomain is
  HTTPS. That is the owner's decision, not a header change to make quietly.
- `access-control-allow-origin: *` on the responses. Everything it exposes is a
  public page, and `*` forbids credentials, so no cookie or token is readable
  through it. Replacing it with the site origin buys nothing measurable and
  would break any future tooling that reads a public asset cross-origin. If a
  private endpoint is ever served from this domain, it must not rely on this
  header for anything.
- A CSP report endpoint. There is nowhere to send reports yet, so
  `report-to` would be noise. When a collector exists, add
  `report-uri`/`report-to` and start with `Content-Security-Policy-Report-Only`
  for a week before enforcing new directives.
- `require-trusted-types-for 'script'`. It would break the one
  `dangerouslySetInnerHTML` in `src/app/publicPages.tsx` unless that call is
  converted to a Trusted Types policy first. Worth doing later, not together
  with this change.

Verification: with these headers applied to the built site, a browser was driven
through 24 routes (12 Arabic, 12 English, including login and certificate) with a
`securitypolicyviolation` listener attached. Zero violations, zero console
errors. As a control, an inline `<script>` injected into a copy of the page was
blocked with `script-src-elem`, so the zero is a real pass and not a listener
that never fires.

The image policy was checked the same way, with the hosts fulfilled locally so no
request reached the project: an image from
`https://titldgxwiinqnlpkasbe.supabase.co/storage/v1/object/public/academy-photos/`
loads, and an image from any other HTTPS host is refused before a request is
made, with an `img-src` violation naming the blocked address. A video from the
project origin is refused today as well, by the `default-src` fallback, which is
the expected state until the gallery/video patch authorises `media-src`.

## Secrets in the bundle

What may reach a browser:

- `VITE_SUPABASE_URL`, the project URL.
- `VITE_SUPABASE_ANON_KEY`, an anon-role JWT. This key is public by design. It
  identifies the project, and row level security decides what it may read.

What may never reach a browser, and does not:

- The `service_role` key, which bypasses RLS.
- `NATIONAL_ID_LOOKUP_KEY` and `NATIONAL_ID_ENCRYPTION_KEY`.
- `GOOGLE_SERVICE_ACCOUNT_JSON`, `GMAIL_APP_PASSWORD`, `CERT_ISSUE_SCRIPT_URL`
  and any other server-side configuration.

Enforcement, in `scripts/verify-build-output.py`, which runs in CI:

1. No `.map` file may exist in `dist/`, and no served file may contain
   `sourceMappingURL`.
2. No served file may contain the string `service_role`.
3. No served file may contain a Supabase secret key (`sb_secret_` followed by a
   key body) or a PEM private key block.
4. Every JWT in the output must decode to role `anon` or `authenticated`. A
   token with any other role fails the build and names the file.
5. The image policy must name its hosts explicitly. `img-src` may not contain
   the scheme-wide `https:` source or a `*`, and any Supabase origin the built
   site loads from must be listed. Because `connect-src` reaches Supabase,
   `img-src` must name at least one explicit Supabase origin even in a build that
   carries no project URL, so a future tightening cannot silently take the
   photographs down. `media-src` is optional here because the gallery patch owns
   it; when it is present the same rules apply, so it cannot be added as a
   wildcard. This check was run against the version that broke the photographs:
   it fails with "connect-src reaches Supabase but img-src names no Supabase
   origin".

`vite.config.ts` now sets `sourcemap: false` explicitly, so a later flag or a
debug build cannot publish maps without the check noticing.

## Developer tools

A browser cannot be stopped from opening its own developer tools. Code that
disables right-click, blocks F12, or hides the page source is bypassed in
seconds, breaks keyboard and screen-reader users, and hides nothing that matters:
the JavaScript, the HTML and the network responses are all already on the
visitor's machine. This repository does not ship any such deterrent.

What actually protects the data, in order:

1. No secret is in the bundle (above).
2. Row level security refuses an unauthorised read even from an open console,
   using the anon key that a console already has.
3. The gates stay closed: the certificate lookup and the contact request intake
   both refuse while their config rows are false.
4. Server-side work that needs a secret runs in an edge function, never in the
   browser.
