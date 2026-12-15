# National-ID key rotation

Two keys exist, both only in the edge function environment. Neither is in the
repository, in a database setting, or in the browser.

| Key | Environment variable | Used by | Purpose |
|---|---|---|---|
| Lookup index | `NATIONAL_ID_LOOKUP_KEY` | `certificate-lookup` (read), `student-national-id` (write) | HMAC-SHA256 over the fourteen digits, stored as `student_private_data.national_id_lookup_hmac` |
| Sealed value | `NATIONAL_ID_ENCRYPTION_KEY` | `student-national-id` (write), rotation tooling (read) | AES-256-GCM, stored as `student_private_data.national_id_ciphertext` |

Both are 32 bytes, written as base64 or 64 hex characters. `decodeKey()` refuses
anything else, so a short key fails at startup instead of weakening the HMAC.

## Why rotation is not a one-line change

The lookup index is a keyed digest: if the key changes, every stored index
becomes unmatchable. The sealed value is encrypted: if the key changes, every
stored value becomes unreadable. So a rotation is a re-index pass, and it needs
both keys at once for the duration.

## Procedure

1. Generate two new 32-byte keys (for example `openssl rand -base64 32`). Keep
   them out of the repository and out of any chat.
2. Add the new values under temporary names in the function environment:
   `NATIONAL_ID_LOOKUP_KEY_NEXT`, `NATIONAL_ID_ENCRYPTION_KEY_NEXT`. Deploy the
   functions with both old and new present; nothing changes yet, because the
   code reads the primary names only.
3. Run the re-index pass, in one transaction per batch, with a small script
   that for each row:
   - opens `national_id_ciphertext` with the old encryption key,
   - computes the new HMAC with the new lookup key,
   - seals the value again with the new encryption key,
   - writes both columns through `public.upsert_student_private_data`.
   The plaintext exists only inside that process. It is never logged, never
   written to a file, and never sent anywhere.
4. Verify: count rows, and for a synthetic test student confirm the read path
   answers with the new key and not with the old one.
5. Promote: set `NATIONAL_ID_LOOKUP_KEY` and `NATIONAL_ID_ENCRYPTION_KEY` to the
   new values, remove the `_NEXT` variables, deploy.
6. Keep the old keys for one rollback window (a day is reasonable), then delete
   them. After that the old ciphertexts are unreadable, which is the point.

## What must not happen

- Never write either key to the database, a migration, a seed, a test fixture, a
  log line or the repository. The unit tests use synthetic 32-byte values built
  in memory.
- Never put either key in a `VITE_*` variable: those are compiled into the
  browser bundle.
- Never run the re-index pass without a backup of `student_private_data` taken
  in the same window, and never run it without step 4's verification.

## If a key is suspected compromised

1. Rotate immediately following the procedure above; the re-index pass is the
   same, there is just no rollback window.
2. Treat every national ID in the table as disclosed to whoever holds the key,
   and record that as an incident.
3. Rotating the lookup key alone stops new matching against the old index; the
   re-index pass is still required before search works again.

## Status

This is a procedure, not an implementation: no rotation script exists yet, and
no key has ever been set outside a developer's local function environment. The
pass in step 3 is the work item when a hosted project exists.
