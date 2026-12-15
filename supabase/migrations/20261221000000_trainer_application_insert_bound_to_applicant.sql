-- ===========================================================================
-- A12 — a trainer application can only be filed against the caller's own
-- admission
-- Security review 2026-12-14, finding A12 (low-medium).
-- ===========================================================================
-- `trainer_apps_insert` (migration 20261106000000, lines 139-141) was:
--
--   for insert to authenticated with check (true)
--
-- so any signed-in account could create an application row against any
-- admission, including one belonging to someone else. The table is keyed on
-- admission_id, so the row is a staff-facing record attached to a stranger's
-- application.
--
-- `authenticated` does hold INSERT on this table (migration 20261109000000), so
-- unlike the assessment write policies this one is reachable by a client.
--
-- Scope: one policy. The applicant may file against their own admission, and
-- only when that admission is a trainer application. Administrators keep their
-- existing policy.
-- ===========================================================================

begin;

drop policy if exists trainer_apps_insert on public.trainer_applications;

create policy trainer_apps_insert on public.trainer_applications
  for insert to authenticated
  with check (
    exists (
      select 1
        from public.admissions a
       where a.id = trainer_applications.admission_id
         and a.applicant_user_id = auth.uid()
         and a.kind = 'trainer_application'
    )
  );

commit;
