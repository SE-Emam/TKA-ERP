-- ===========================================================================
-- A8 — a trainer reads only the lessons of groups they are assigned to
-- Security review 2026-12-14, finding A8. Owner-approved fix order
-- (2026-12-14, item 4 in the follow-up batch).
-- ===========================================================================
-- `lessons_member_read` (migration 20261105000000, lines 139-141) admitted any
-- holder of the trainer role:
--
--   using (public.is_admin() or public.is_trainer() or exists (
--     select 1 from public.group_memberships gm
--      where gm.group_id = lessons.group_id and gm.student_id = auth.uid()));
--
-- Lesson rows carry a meeting link, so any trainer account could read every
-- group's schedule and every group's meeting link, not only their own. The
-- rest of the codebase already scopes a trainer by an active
-- trainer_assignments row (record_attendance, approve_attendance,
-- get_group_meeting_link, update_lesson_meeting_url); this policy was the
-- outlier, and it contradicted the rule stated in 08-security-and-rls.md that a
-- trainer reaches a meeting link only through the assignment-checked function.
--
-- Scope: one policy. Administrators are unchanged. A trainer now needs both the
-- trainer role and an active assignment for the lesson's group, so revoking the
-- role (finding A1) still removes lesson access while the assignment row
-- remains. A student still reads the lessons of a group they belong to, now with
-- the same active-membership condition the attendance policies already use, so
-- an ended membership stops granting the schedule.
-- ===========================================================================

begin;

drop policy if exists lessons_member_read on public.lessons;

create policy lessons_member_read on public.lessons
  for select to authenticated
  using (
    public.is_admin()
    or (
      public.is_trainer()
      and exists (
        select 1
          from public.trainer_assignments ta
         where ta.trainer_id = auth.uid()
           and ta.group_id = lessons.group_id
           and ta.ended_at is null
      )
    )
    or exists (
      select 1
        from public.group_memberships gm
       where gm.group_id = lessons.group_id
         and gm.student_id = auth.uid()
         and gm.ended_at is null
    )
  );

commit;
