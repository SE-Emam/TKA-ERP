# Supabase Edge Functions — closed by default

No Edge Function is enabled in the foundation migration.

The following operations remain blocked until their owner/security contracts
are approved: authentication/bootstrap and staff invitations; PII encryption
and keyed lookup; admission creation/review/correction; guardian verification;
supervisor grant evaluation; lesson access; financial mutations; audit archive;
certificate issuance/lookup; and Storage signed-URL issuance.

Do not add a function that trusts a client-supplied actor, role, account state,
scope, owner ID, or payment amount without rechecking the authoritative records
inside the same transaction. Any future `SECURITY DEFINER` function must use a
fixed safe `search_path`, a narrowly-owned role, qualified object names, and
explicitly revoked/default-deny `EXECUTE` privileges.

This directory intentionally contains no placeholder endpoint and no secrets.
