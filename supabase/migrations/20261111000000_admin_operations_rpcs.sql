-- Migration 20261111000000_admin_operations_rpcs.sql
-- Enterprise Operational RPCs & Student Group Permissions
-- Enables real creation and management for:
-- 1. Student read access on their own groups & group memberships
-- 2. Group creation & status management
-- 3. Course / material creation
-- 4. Trainer assignment to groups
-- 5. Lecture scheduling & Microsoft Teams meeting URL management
-- 6. User role assignment & supervisor grants checklist management

-- ============================================================================
-- 1. Student Read Policies on Groups and Memberships
-- ============================================================================
drop policy if exists group_memberships_student_read on public.group_memberships;
create policy group_memberships_student_read on public.group_memberships
  for select to authenticated
  using (student_id = auth.uid());

drop policy if exists groups_student_read on public.groups;
create policy groups_student_read on public.groups
  for select to authenticated
  using (exists (
    select 1 from public.group_memberships gm
    where gm.group_id = groups.id and gm.student_id = auth.uid()
  ));

-- ============================================================================
-- 2. Group Creation & Management RPC
-- ============================================================================
create or replace function public.create_group(
  p_course_id uuid,
  p_code text,
  p_level_name text,
  p_planned_lessons integer default 12,
  p_lesson_minutes integer default 60,
  p_status text default 'open'
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_group_id uuid;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if not (
    public.is_admin()
    or exists (
      select 1 from public.supervisor_grants g
      where g.supervisor_id = v_actor
        and g.permission_key = 'groups.manage'
        and g.revoked_at is null
        and (
          (g.scope_type = 'all' and g.scope_id is null)
          or (g.scope_type = 'course' and g.scope_id = p_course_id)
        )
    )
  ) then
    raise exception 'not authorized: admin or groups.manage grant required';
  end if;

  if not exists (select 1 from public.courses where id = p_course_id) then
    raise exception 'course_not_found: الكورس المحدد غير موجود';
  end if;

  if p_planned_lessons <= 0 or p_lesson_minutes <= 0 then
    raise exception 'invalid_lessons_params: عدد المحاضرات ومدتها يجب أن تكون أعداداً موجبة';
  end if;

  if p_status not in ('open', 'in_progress', 'closed') then
    raise exception 'invalid_status: حالة المجموعة يجب أن تكون open أو in_progress أو closed';
  end if;

  insert into public.groups (
    course_id, code, level_name, planned_lessons, lesson_minutes, status, created_by
  ) values (
    p_course_id, trim(p_code), trim(p_level_name), p_planned_lessons, p_lesson_minutes, p_status, v_actor
  ) returning id into v_group_id;

  return v_group_id;
end $$;

revoke all on function public.create_group(uuid, text, text, integer, integer, text) from public;
grant execute on function public.create_group(uuid, text, text, integer, integer, text) to authenticated;

-- ============================================================================
-- 3. Course Creation RPC
-- ============================================================================
create or replace function public.create_course(
  p_title text,
  p_slug text,
  p_program_id uuid default null,
  p_mode text default 'cohort'
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_course_id uuid;
  v_prog_id uuid := p_program_id;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if not public.is_admin() then
    raise exception 'not authorized: admin only';
  end if;

  if v_prog_id is null then
    select id into v_prog_id from public.programs limit 1;
  end if;

  insert into public.courses (
    title, slug, program_id, mode, published
  ) values (
    trim(p_title), trim(p_slug), v_prog_id, p_mode, true
  ) returning id into v_course_id;

  return v_course_id;
end $$;

revoke all on function public.create_course(text, text, uuid, text) from public;
grant execute on function public.create_course(text, text, uuid, text) to authenticated;

-- ============================================================================
-- 4. Trainer Assignment to Group RPC
-- ============================================================================
create or replace function public.assign_trainer_to_group(
  p_group_id uuid,
  p_trainer_id uuid,
  p_subject text default 'Computer Science'
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_assignment_id uuid;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if not public.is_admin() then
    raise exception 'not authorized: admin only';
  end if;

  if not exists (select 1 from public.groups where id = p_group_id) then
    raise exception 'group_not_found: المجموعة غير موجودة';
  end if;

  if not exists (select 1 from public.profiles where id = p_trainer_id) then
    raise exception 'trainer_not_found: المدرب المحدد غير موجود في الحسابات';
  end if;

  -- Ensure user has trainer role
  if not exists (select 1 from public.user_roles where user_id = p_trainer_id and role = 'trainer' and revoked_at is null) then
    insert into public.user_roles (user_id, role, granted_by)
      values (p_trainer_id, 'trainer', v_actor)
      on conflict do nothing;
  end if;

  insert into public.trainer_assignments (
    group_id, trainer_id, subject, assigned_by
  ) values (
    p_group_id, p_trainer_id, trim(p_subject), v_actor
  ) returning id into v_assignment_id;

  return v_assignment_id;
end $$;

revoke all on function public.assign_trainer_to_group(uuid, uuid, text) from public;
grant execute on function public.assign_trainer_to_group(uuid, uuid, text) to authenticated;

-- ============================================================================
-- 5. Legacy lesson scheduling RPCs. Superseded by the group-level Teams
-- meeting-link migration `20261201000000_group_teams_meeting_links.sql`.
-- ============================================================================
create or replace function public.schedule_group_lesson(
  p_group_id uuid,
  p_starts_at timestamptz,
  p_meeting_url text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_assignment_id uuid;
  v_lesson_id uuid;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if not (public.is_admin() or (public.is_trainer() and exists (
       select 1 from public.trainer_assignments where trainer_id = v_actor and group_id = p_group_id and ended_at is null))) then
    raise exception 'not authorized';
  end if;

  select id into v_assignment_id
    from public.trainer_assignments
    where group_id = p_group_id and ended_at is null
    limit 1;

  if v_assignment_id is null then
    raise exception 'no_trainer_assigned: يجب إسناد مدرب للمجموعة أولاً قبل جدولة المحاضرة';
  end if;

  insert into public.lessons (
    group_id, trainer_assignment_id, starts_at, meeting_url, status
  ) values (
    p_group_id, v_assignment_id, p_starts_at, coalesce(p_meeting_url, 'https://teams.microsoft.com/tka-' || substr(md5(random()::text), 1, 8)), 'scheduled'
  ) returning id into v_lesson_id;

  return v_lesson_id;
end $$;

revoke all on function public.schedule_group_lesson(uuid, timestamptz, text) from public;
grant execute on function public.schedule_group_lesson(uuid, timestamptz, text) to authenticated;

create or replace function public.update_lesson_meeting_url(
  p_lesson_id uuid,
  p_meeting_url text,
  p_status text default 'scheduled'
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
       select 1 from public.trainer_assignments where trainer_id = v_actor and group_id = v_lesson.group_id))) then
    raise exception 'not authorized';
  end if;

  if p_status not in ('scheduled', 'live', 'ended', 'cancelled') then
    raise exception 'invalid_status';
  end if;

  update public.lessons
    set meeting_url = p_meeting_url,
        status = p_status
    where id = p_lesson_id;
end $$;

revoke all on function public.update_lesson_meeting_url(uuid, text, text) from public;
grant execute on function public.update_lesson_meeting_url(uuid, text, text) to authenticated;

-- ============================================================================
-- 6. User Provisioning & Roles Management RPCs
-- ============================================================================
create or replace function public.admin_assign_role(
  p_user_id uuid,
  p_role text
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_app_role public.app_role;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if not public.is_admin() then raise exception 'not authorized: admin only'; end if;

  begin
    v_app_role := p_role::public.app_role;
  exception when others then
    raise exception 'invalid_role: must be student, guardian, trainer, supervisor, or admin';
  end;

  insert into public.user_roles (user_id, role, granted_by)
    values (p_user_id, v_app_role, v_actor)
    on conflict (user_id, role, granted_at) do nothing;
end $$;

revoke all on function public.admin_assign_role(uuid, text) from public;
grant execute on function public.admin_assign_role(uuid, text) to authenticated;

create or replace function public.admin_revoke_role(
  p_user_id uuid,
  p_role text
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_app_role public.app_role;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if not public.is_admin() then raise exception 'not authorized: admin only'; end if;

  v_app_role := p_role::public.app_role;

  update public.user_roles
    set revoked_at = now()
    where user_id = p_user_id and role = v_app_role and revoked_at is null;
end $$;

revoke all on function public.admin_revoke_role(uuid, text) from public;
grant execute on function public.admin_revoke_role(uuid, text) to authenticated;

-- ============================================================================
-- 7. Supervisor Grants Checklist RPCs (docs/supervisor-grant-matrix.md)
-- ============================================================================

-- Ensure supervisor_grants supports 'trainer' scope per approved matrix
alter table public.supervisor_grants
  drop constraint if exists supervisor_grants_scope_type_check;

alter table public.supervisor_grants
  add constraint supervisor_grants_scope_type_check
  check (scope_type in ('all', 'course', 'group', 'admissions', 'trainer'));

create or replace function private.validate_supervisor_grant_scope()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  if new.scope_id is null then
    return new;
  end if;

  if new.scope_type = 'course'
     and not exists (select 1 from public.courses where id = new.scope_id) then
    raise exception 'grant_scope_missing: course % does not exist', new.scope_id
      using errcode = '23503';
  end if;

  if new.scope_type = 'group'
     and not exists (select 1 from public.groups where id = new.scope_id) then
    raise exception 'grant_scope_missing: group % does not exist', new.scope_id
      using errcode = '23503';
  end if;

  if new.scope_type = 'trainer'
     and not exists (select 1 from public.profiles where id = new.scope_id) then
    raise exception 'grant_scope_missing: trainer profile % does not exist', new.scope_id
      using errcode = '23503';
  end if;

  return new;
end;
$$;

create or replace function public.admin_grant_supervisor_permission(
  p_supervisor_id uuid,
  p_permission_key text,
  p_scope_type text,
  p_scope_id uuid default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_grant_id uuid;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if not public.is_admin() then raise exception 'not authorized: admin only'; end if;

  if p_permission_key not in (
    'admissions.review', 'groups.view', 'groups.manage', 'trainers.view',
    'finance.view', 'finance.manage', 'operations.view', 'archive.view',
    'reports.view', 'permissions.view'
  ) then
    raise exception 'invalid_grant_key: unapproved grant key %', p_permission_key;
  end if;

  if p_scope_type not in ('all', 'course', 'group', 'admissions', 'trainer') then
    raise exception 'invalid_scope_type';
  end if;

  -- Ensure supervisor role exists
  if not exists (select 1 from public.user_roles where user_id = p_supervisor_id and role = 'supervisor' and revoked_at is null) then
    insert into public.user_roles (user_id, role, granted_by)
      values (p_supervisor_id, 'supervisor', v_actor)
      on conflict do nothing;
  end if;

  -- Revoke any existing identical grant before inserting new active grant
  update public.supervisor_grants
    set revoked_at = now()
    where supervisor_id = p_supervisor_id
      and permission_key = p_permission_key
      and scope_type = p_scope_type
      and scope_id is not distinct from p_scope_id
      and revoked_at is null;

  insert into public.supervisor_grants (
    supervisor_id, permission_key, scope_type, scope_id, granted_by
  ) values (
    p_supervisor_id, p_permission_key, p_scope_type, p_scope_id, v_actor
  ) returning id into v_grant_id;

  return v_grant_id;
end $$;

revoke all on function public.admin_grant_supervisor_permission(uuid, text, text, uuid) from public;
grant execute on function public.admin_grant_supervisor_permission(uuid, text, text, uuid) to authenticated;

create or replace function public.admin_revoke_supervisor_permission(
  p_grant_id uuid
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if not public.is_admin() then raise exception 'not authorized: admin only'; end if;

  update public.supervisor_grants
    set revoked_at = now()
    where id = p_grant_id and revoked_at is null;
end $$;

revoke all on function public.admin_revoke_supervisor_permission(uuid) from public;
grant execute on function public.admin_revoke_supervisor_permission(uuid) to authenticated;
