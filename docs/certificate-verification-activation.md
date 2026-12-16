# Certificate verification — activation and what is still unverified

Status: code complete, **not activated**. Nothing here has been run against the
hosted Supabase project or the live site. The owner (Rodaina) performs every
step below.

## What the code now does

- Two search paths, one public endpoint. Both go through the
  `certificate-lookup` edge function:
  - **serial** — `400213` or `400213BT` (serial plus MK). No key needed, but it
    needs the per-source limit, which only the function can apply.
  - **national ID** — the browser posts 14 digits; the function computes the
    keyed HMAC with a key it alone holds. The plaintext never reaches the
    database and is never logged.
- The function keeps a per-source counter (`certificate_lookup_source_hit`) and
  a per-value counter (`certificate_lookup_throttle`), and refuses over either
  limit before any lookup. A refusal says nothing about whether the value
  exists.
- `public.public_certificate_lookup(text, text)` is **no longer granted to
  `anon` or `authenticated`**. Serial search from the browser would have no
  per-source limit, so it is not a public path any more. It stays for
  operators, granted to `service_role` only.
- `public.certificate_lookup_by_serial(text)` and
  `public.certificate_lookup_by_national_id(text)` are both `service_role` only,
  both check `certificate_lookup_config.enabled` **before** doing anything, and
  both union the legacy table with `public.certificates`.
- `public.legacy_certificates` has RLS enabled and forced, no policies at all,
  and no grant to any client role. `document_url` is `https` only by check
  constraint, and the page still runs every link through `safeDocumentUrl()`.
- The page shows the five PUB-04 fields only. When the service cannot answer it
  shows one plain sentence and the WhatsApp route — never a system or
  environment message, and never a fabricated "not found".

## The migration

`supabase/migrations/20261233000000_legacy_certificates.sql`

It creates the legacy table, replaces both lookup functions and revokes the
public RPC grant. It is additive and idempotent apart from the revoke.

## Activation, in this order

1. **Deploy the edge function** `certificate-lookup` (it now serves both
   modes), with `NATIONAL_ID_LOOKUP_KEY` set to the same key as before, plus
   `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and optionally
   `CERT_LOOKUP_MAX_PER_SOURCE` (default 20 per 10 minutes).
2. **Apply the migration.** After this point the old browser code cannot search
   by serial; the page degrades to the WhatsApp sentence until the new build is
   live. Applying the migration and deploying the site together avoids the gap.
3. **Import the legacy rows** into `public.legacy_certificates` from the sheet:
   - `serial` — the six-digit serial, text, primary key (`400102`…`400225`);
   - `mk` — the MK code, uppercase, null when the certificate has none;
   - `printed_name` — the name exactly as printed;
   - `course_name` — the corrected course name (**MIT Scratch**, not "Scrath");
   - `issued_month` — `YYYY-MM` (casts to the first of the month); leave null if
     the sheet has no month;
   - `document_url` — the Drive link, `https` only, or null;
   - `national_id_hmac` — HMAC-SHA256 of the national ID under the same key the
     function holds, as 32 raw bytes (`bytea`), or null.
   Do not import a plaintext national ID: the table has no column for one.
   `400194` is void in the sheet; either omit it or import it and decide what
   the page should say, but do not invent a certificate for it.
4. **Set the environment on Vercel** (`VITE_SUPABASE_URL`,
   `VITE_SUPABASE_ANON_KEY`) and redeploy, so the page can reach the function.
5. **Test 400213 (serial), 400213BT (serial plus MK), 400194 (void) and one
   national ID**, then flip the gate:

   ```sql
   update public.certificate_lookup_config
      set enabled = true, enabled_at = now()
    where id;
   ```

   Until that row is true, both lookup functions refuse, the page shows the
   WhatsApp sentence, and no certificate data leaves the database.

## What remains unverified, and by whom

- **The migration has never been executed.** No PostgreSQL server exists in the
  build environment (client binaries only), so the SQL was reviewed and not
  run. It needs a run against a scratch database or the hosted project before
  anyone relies on it. The risk is concentrated in the two `create or replace`
  bodies and the `union all` ordering.
- **The edge function has not been deployed or called.** Its handler is covered
  by unit tests with injected collaborators (16 cases, including serial
  normalisation, the per-source refusal and a 502 that echoes nothing), but the
  Deno wiring in `index.ts` has not run.
- **An empty `legacy_certificates` table is not activation.** With no rows, a
  serial search answers "no certificate has been issued for this number", which
  is correct for the database and wrong for the academy. Import first, then
  enable.
- **The per-source limit is per source as the function sees it** (client
  address headers). Behind a proxy that rewrites them, two visitors can share a
  counter. That is a deployment property, not something the code can fix.
- **Document links are public Drive links.** They are shown because the academy
  already gave them to families, and they are https-only, but anyone holding the
  link can open the file. Short-lived signed links remain the stronger fix
  (finding G4) and are not in this patch.
