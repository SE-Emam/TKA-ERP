-- Migration 20261201000000_group_teams_meeting_links.sql
-- Fixed Microsoft Teams meeting link per group.
-- The meeting URL is intentionally not a lesson property: lessons keep their
-- schedule/status/attendance lifecycle, while the group owns the room link.

do $$
begin
  create type public.meeting_provider as enum ('teams');
exception
  when duplicate_object then null;
end $$;

alter table public.groups
  add column meeting_provider public.meeting_provider,
  add column meeting_url text,
  add column meeting_updated_at timestamptz,
  add column meeting_updated_by uuid;

alter table public.groups
  add constraint groups_meeting_url_https_check check (
    meeting_url is null
    or (
      meeting_url ~ '^https://[^[:space:]]+$'
      and split_part(split_part(meeting_url, '/', 3), '?', 1) in ('teams.microsoft.com', 'www.teams.microsoft.com', 'teams.live.com', 'www.teams.live.com')
    )
  );

alter table public.groups
  add constraint groups_meeting_provider_url_pair_check check (
    (meeting_provider is null and meeting_url is null)
    or (meeting_provider is not null and meeting_url is not null)
  );

alter table public.groups
  add constraint groups_meeting_updated_by_fk
  foreign key (meeting_updated_by) references auth.users(id) on delete restrict;

-- Meeting-link columns are never exposed through broad table reads. Clients
-- must use get_group_meeting_link, which applies the audience checks below.
revoke select (meeting_provider, meeting_url, meeting_updated_at, meeting_updated_by)
  on public.groups from authenticated;

-- The old lesson-level link and its mutator are retired. Existing rows are
-- deliberately not migrated because they were generated Microsoft Teams links and are
-- not valid Teams group links.
drop function if exists public.update_lesson_meeting_url(uuid, text, text);
alter table public.lessons drop column meeting_url;

create or replace function public.update_lesson_status(
  p_lesson_id uuid,
  p_status text
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_lesson record;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  select * into v_lesson from public.lessons where id = p_lesson_id;
  if not found then raise exception 'lesson not found'; end if;
  if not (public.is_admin() or (public.is_trainer() and exists (
       select 1 from public.trainer_assignments
       where trainer_id = v_actor and group_id = v_lesson.group_id and ended_at is null))) then
    raise exception 'not authorized';
  end if;
  if p_status not in ('scheduled', 'live', 'ended', 'cancelled') then
    raise exception 'invalid_status';
  end if;
  update public.lessons set status = p_status where id = p_lesson_id;
end $$;

revoke all on function public.update_lesson_status(uuid, text) from public;
grant execute on function public.update_lesson_status(uuid, text) to authenticated;

-- Scheduling creates a lesson only. It never generates or accepts a meeting
-- URL; callers use the group's fixed Teams link through the access function.
drop function if exists public.schedule_group_lesson(uuid, timestamptz, text);
create or replace function public.schedule_group_lesson(
  p_group_id uuid,
  p_starts_at timestamptz
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_assignment_id uuid;
  v_lesson_id uuid;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if not (public.is_admin() or (public.is_trainer() and exists (
       select 1 from public.trainer_assignments
       where trainer_id = v_actor and group_id = p_group_id and ended_at is null))) then
    raise exception 'not authorized';
  end if;

  select id into v_assignment_id
    from public.trainer_assignments
    where group_id = p_group_id and ended_at is null
    order by started_at desc
    limit 1;

  if v_assignment_id is null then
    raise exception 'no_trainer_assigned: يجب إسناد مدرب للمجموعة أولاً قبل جدولة المحاضرة';
  end if;

  insert into public.lessons (group_id, trainer_assignment_id, starts_at, status)
    values (p_group_id, v_assignment_id, p_starts_at, 'scheduled')
    returning id into v_lesson_id;

  return v_lesson_id;
end $$;

revoke all on function public.schedule_group_lesson(uuid, timestamptz) from public;
grant execute on function public.schedule_group_lesson(uuid, timestamptz) to authenticated;

create or replace function public.set_group_meeting_link(
  p_group_id uuid,
  p_provider text,
  p_meeting_url text
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_url text := nullif(btrim(p_meeting_url), '');
  v_host text;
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
  ) then
    raise exception 'not authorized: group meeting link requires admin, scoped supervisor grant, or active trainer assignment';
  end if;

  if lower(coalesce(p_provider, '')) <> 'teams' then
    raise exception 'invalid_meeting_provider: only teams is enabled';
  end if;
  if v_url is null then
    update public.groups
      set meeting_provider = null,
          meeting_url = null,
          meeting_updated_at = now(),
          meeting_updated_by = v_actor
      where id = p_group_id;
    return;
  end if;

  v_host := split_part(split_part(v_url, '/', 3), '?', 1);
  if v_url !~ '^https://[^[:space:]]+$'
     or v_host not in ('teams.microsoft.com', 'www.teams.microsoft.com', 'teams.live.com', 'www.teams.live.com') then
    raise exception 'invalid_meeting_url: expected an HTTPS Microsoft Teams URL';
  end if;

  update public.groups
    set meeting_provider = 'teams',
        meeting_url = v_url,
        meeting_updated_at = now(),
        meeting_updated_by = v_actor
    where id = p_group_id;
end $$;

revoke all on function public.set_group_meeting_link(uuid, text, text) from public;
grant execute on function public.set_group_meeting_link(uuid, text, text) to authenticated;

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
      where gl.guardian_id = v_actor and gm.group_id = p_group_id and gm.ended_at is null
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
