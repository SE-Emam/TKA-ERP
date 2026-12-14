-- Supervisor read paths for the keys that had no data surface yet.
--
-- The admin console already lets the owner grant `trainers.view`,
-- `courses.manage`, `operations.view`, and `archive.view`, but only the write
-- checks existed for some of them. A grant the server silently ignores is
-- misleading, so each key gets the narrowest read policy that matches its
-- approved scope. Writes stay RPC-only; nothing here widens a write path.
--
-- The administrator remains the only actor who grants or revokes permissions.

-- ---------------------------------------------------------------------------
-- 1. trainers.view: read the trainer's profile and their group assignments.
--    Scope is a concrete trainer id or the global ("all") grant.
-- ---------------------------------------------------------------------------
drop policy if exists profiles_supervisor_trainers_read on public.profiles;
create policy profiles_supervisor_trainers_read on public.profiles
  for select to authenticated
  using (
    public.has_grant(auth.uid(), 'trainers.view', 'trainer', profiles.id)
    or public.has_grant(auth.uid(), 'trainers.view', 'all', null)
  );

drop policy if exists trainer_assignments_supervisor_read on public.trainer_assignments;
create policy trainer_assignments_supervisor_read on public.trainer_assignments
  for select to authenticated
  using (
    public.has_grant(auth.uid(), 'trainers.view', 'trainer', trainer_assignments.trainer_id)
    or public.has_grant(auth.uid(), 'trainers.view', 'all', null)
    or public.has_grant(auth.uid(), 'groups.view', 'group', trainer_assignments.group_id)
    or public.has_grant(auth.uid(), 'groups.manage', 'group', trainer_assignments.group_id)
  );

-- ---------------------------------------------------------------------------
-- 2. courses.manage: the course creator must read the courses it manages,
--    including unpublished rows. `courses.manage` is an all-scope key.
-- ---------------------------------------------------------------------------
drop policy if exists courses_supervisor_manage_read on public.courses;
create policy courses_supervisor_manage_read on public.courses
  for select to authenticated
  using (public.has_grant(auth.uid(), 'courses.manage', 'all', null));

-- ---------------------------------------------------------------------------
-- 3. operations.view / archive.view: read-only audit surfaces.
-- ---------------------------------------------------------------------------
drop policy if exists audit_supervisor_operations_read on public.audit_events;
create policy audit_supervisor_operations_read on public.audit_events
  for select to authenticated
  using (public.has_grant(auth.uid(), 'operations.view', 'all', null));

drop policy if exists audit_archive_supervisor_read on public.audit_archive;
create policy audit_archive_supervisor_read on public.audit_archive
  for select to authenticated
  using (public.has_grant(auth.uid(), 'archive.view', 'all', null));

-- `reports.view` is an aggregate read permission over data the supervisor can
-- already read; it has no separate table to open here. `permissions.view` is
-- served by supervisor_grants_own. Both remain explicit grants and never widen
-- another key's scope.
