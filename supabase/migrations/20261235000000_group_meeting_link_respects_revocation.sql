-- ===========================================================================
-- The group meeting link ignores a revoked guardian link
-- Phase 0 audit 2026-12-17, decision 7 (approved by the owner, 17 Dec 2026).
-- ===========================================================================
-- `get_group_meeting_link` decides who may read a group's meeting URL. One of
-- its five branches is the guardian branch, and it tested the guardian link
-- without `revoked_at`, so a guardian whose link had been revoked could still
-- fetch the meeting link for their former student's group.
--
-- The fix is one predicate. Everything else in the function is unchanged, and
-- `create or replace` keeps the existing EXECUTE grants and owner.
-- ===========================================================================

begin;

create or replace function public.get_group_meeting_link(p_group_id uuid)
returns table(provider text, meeting_url text, updated_at timestamptz, updated_by uuid)
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if not exists (select 1 from public.groups where id = p_group_id) then
    raise exception 'group not found';
  end if;

  if not (
    public.is_admin()
    or exists (
      select 1 from public.trainer_assignments ta
      where ta.trainer_id = v_actor and ta.group_id = p_group_id and ta.ended_at is null
    )
    or public.has_grant(v_actor, 'groups.manage', 'group', p_group_id)
    or exists (
      select 1 from public.group_memberships gm
      where gm.group_id = p_group_id and gm.student_id = v_actor and gm.ended_at is null
    )
    or exists (
      select 1
      from public.guardian_links gl
      join public.group_memberships gm on gm.student_id = gl.student_id
      where gl.guardian_id = v_actor
        and gl.revoked_at is null
        and gm.group_id = p_group_id
        and gm.ended_at is null
    )
  ) then
    raise exception 'not authorized';
  end if;

  return query
    select g.meeting_provider::text, g.meeting_url, g.meeting_updated_at, g.meeting_updated_by
    from public.groups g
    where g.id = p_group_id and g.meeting_url is not null;
end $$;

revoke all on function public.get_group_meeting_link(uuid) from public;
grant execute on function public.get_group_meeting_link(uuid) to authenticated;

commit;
