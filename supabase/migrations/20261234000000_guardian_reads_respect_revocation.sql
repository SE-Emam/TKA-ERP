-- ===========================================================================
-- Guardian reads must ignore a revoked link
-- Phase 0 audit 2026-12-17, decision 4 (approved by the owner, 17 Dec 2026).
-- ===========================================================================
-- `guardian_links` keeps history: a link is revoked by setting `revoked_at`
-- and the row is never deleted (see the one_active_guardian_link index, which
-- is partial on revoked_at is null). The three guardian read policies tested
-- guardian_id and student_id only, so a guardian whose link had been revoked
-- still read the student's enrollments and assessments with their own token,
-- and still saw the link row itself.
--
-- The client already asks for active links (`GuardianWorkspaceView.tsx:84` and
-- `RoleWorkspace.tsx:646` filter `revoked_at is null`), so this closes the
-- database path without changing what the application shows.
--
-- Scope: three policy definitions. No table, grant, function or data change.
-- ===========================================================================

begin;

drop policy if exists guardian_links_own on public.guardian_links;
create policy guardian_links_own on public.guardian_links for select to authenticated
  using (guardian_id = auth.uid() and revoked_at is null);

drop policy if exists enrollments_guardian_read on public.enrollments;
create policy enrollments_guardian_read on public.enrollments for select to authenticated
  using (public.is_guardian() and exists (
    select 1
      from public.guardian_links gl
     where gl.guardian_id = auth.uid()
       and gl.student_id = enrollments.student_id
       and gl.revoked_at is null));

drop policy if exists assessments_guardian_read on public.assessments;
create policy assessments_guardian_read on public.assessments for select to authenticated
  using (public.is_guardian() and exists (
    select 1
      from public.guardian_links gl
     where gl.guardian_id = auth.uid()
       and gl.student_id = assessments.student_id
       and gl.revoked_at is null));

commit;
