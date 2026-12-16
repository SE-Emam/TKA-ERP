-- Force row level security on the admissions gate table.
--
-- 20261233020000 created public.admissions_config with RLS enabled but not
-- forced, which makes it the only public table in this schema without the
-- force flag. Forcing it restores the invariant the rest of the schema keeps:
-- the table owner cannot read or write the row while bypassing its policies.
--
-- Behaviour is unchanged for the application: the gate is read through the
-- security-definer function public.admissions_accepting(), and anon holds no
-- grant on the table at all. Idempotent, so re-running it is a no-op.

alter table public.admissions_config force row level security;
