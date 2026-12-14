-- Owner decisions (2026-12-05): a granted supervisor may
--   1. approve lesson attendance inside the granted scope,
--   2. create a course,
--   3. add the trainer role to another existing account.
--
-- The administrator remains the only actor who grants/revokes supervisor
-- permissions, admin roles, and supervisor roles. No self-role assignment.
-- These actions only open with an explicit grant key; supervisor status alone
-- still grants nothing.

-- ---------------------------------------------------------------------------
-- 1. Approved grant-key allowlist: add courses.manage, trainers.manage,
--    attendance.approve.
-- ---------------------------------------------------------------------------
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
    'trainers.manage', 'finance.view', 'finance.manage', 'operations.view',
    'archive.view', 'reports.view', 'permissions.view', 'courses.manage',
    'attendance.approve'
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

-- ---------------------------------------------------------------------------
-- 2. Course creation: admin or courses.manage (all scope).
--    A course is a global object, so a per-course scope has no meaning here.
-- ---------------------------------------------------------------------------
create or replace function public.create_course(
  p_title text,
  p_slug text,
  p_program_id uuid default null,
  p_mode text default 'approval_required'
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_course_id uuid;
  v_prog_id uuid := p_program_id;
  v_mode public.course_mode;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;

  if not (
    public.is_admin()
    or public.has_grant(v_actor, 'courses.manage', 'all', null)
  ) then
    raise exception 'not authorized: admin or courses.manage grant required';
  end if;

  if coalesce(btrim(p_title), '') = '' then
    raise exception 'invalid_title: عنوان المقرر مطلوب';
  end if;
  if coalesce(btrim(p_slug), '') = '' then
    raise exception 'invalid_slug: المعرف النصي للمقرر مطلوب';
  end if;

  -- Fail with a readable message instead of a raw enum cast error.
  if p_mode is null or p_mode not in ('approval_required', 'free') then
    raise exception 'invalid_mode: % (allowed: approval_required, free)', coalesce(p_mode, 'null');
  end if;
  v_mode := p_mode::public.course_mode;

  if v_prog_id is null then
    select id into v_prog_id from public.programs order by created_at limit 1;
  elsif not exists (select 1 from public.programs where id = v_prog_id) then
    raise exception 'program_not_found: المسار المحدد غير موجود';
  end if;

  if exists (select 1 from public.courses where slug = btrim(p_slug)) then
    raise exception 'slug_taken: المعرف النصي مستخدم بالفعل';
  end if;

  insert into public.courses (
    title, slug, program_id, mode, published
  ) values (
    btrim(p_title), btrim(p_slug), v_prog_id, v_mode, true
  ) returning id into v_course_id;

  return v_course_id;
end $$;

revoke all on function public.create_course(text, text, uuid, text) from public;
grant execute on function public.create_course(text, text, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Add the trainer role to an existing account.
--    Admin, or trainers.manage (all scope). Only the trainer role can be
--    added, and never to the acting user.
-- ---------------------------------------------------------------------------
create or replace function public.assign_trainer_role(p_user_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'not authenticated'; end if;

  if not (
    public.is_admin()
    or public.has_grant(v_actor, 'trainers.manage', 'all', null)
  ) then
    raise exception 'not authorized: admin or trainers.manage grant required';
  end if;

  if p_user_id is null or not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'account_not_found: لا يوجد حساب مستخدم بهذا المعرف';
  end if;

  if p_user_id = v_actor then
    raise exception 'self_role_assignment_forbidden: لا يمكن للمشرف منح نفسه دور مدرب';
  end if;

  if exists (
    select 1 from public.user_roles
    where user_id = p_user_id and role = 'trainer' and revoked_at is null
  ) then
    return;
  end if;

  insert into public.user_roles (user_id, role, granted_by)
    values (p_user_id, 'trainer', v_actor);
end $$;

revoke all on function public.assign_trainer_role(uuid) from public;
grant execute on function public.assign_trainer_role(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Trainer assignment: keep groups.manage scope checks, and allow an actor
--    with trainers.manage to add the trainer role as part of the assignment.
--    A supervisor with groups.manage only still gets trainer_role_missing.
-- ---------------------------------------------------------------------------
create or replace function public.assign_trainer_to_group(
  p_group_id uuid,
  p_trainer_id uuid,
  p_subject text default 'Computer Science'
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_course_id uuid;
  v_assignment_id uuid;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;

  select course_id into v_course_id from public.groups where id = p_group_id;
  if v_course_id is null then
    raise exception 'group_not_found: المجموعة غير موجودة';
  end if;

  if not (
    public.is_admin()
    or public.has_grant(v_actor, 'groups.manage', 'group', p_group_id)
    or public.has_grant(v_actor, 'groups.manage', 'course', v_course_id)
    or public.has_grant(v_actor, 'groups.manage', 'all', null)
  ) then
    raise exception 'not authorized: admin or groups.manage grant required';
  end if;

  if not exists (select 1 from public.profiles where id = p_trainer_id) then
    raise exception 'trainer_not_found: المدرب المحدد غير موجود في الحسابات';
  end if;

  if not exists (
    select 1 from public.user_roles
    where user_id = p_trainer_id and role = 'trainer' and revoked_at is null
  ) then
    -- Only the administrator or a trainer-manager may create the role.
    if not (
      public.is_admin()
      or public.has_grant(v_actor, 'trainers.manage', 'all', null)
    ) then
      raise exception 'trainer_role_missing: الحساب المحدد لا يحمل دور مدرب معتمد';
    end if;
    insert into public.user_roles (user_id, role, granted_by)
      values (p_trainer_id, 'trainer', v_actor)
      on conflict do nothing;
  end if;

  select id into v_assignment_id
    from public.trainer_assignments
    where group_id = p_group_id and trainer_id = p_trainer_id and ended_at is null
    limit 1;

  if v_assignment_id is not null then
    return v_assignment_id;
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

-- ---------------------------------------------------------------------------
-- 5. Attendance approval: admin, the assigned trainer, or a supervisor with
--    attendance.approve in the lesson's group/course/all scope.
-- ---------------------------------------------------------------------------
create or replace function public.approve_lesson_attendance(p_lesson_id uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_lesson record;
  v_course_id uuid;
  v_count integer;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;

  select * into v_lesson from public.lessons where id = p_lesson_id;
  if not found then raise exception 'lesson not found'; end if;

  select course_id into v_course_id from public.groups where id = v_lesson.group_id;

  if not (
    public.is_admin()
    or (
      public.is_trainer()
      and exists (
        select 1 from public.trainer_assignments ta
        where ta.trainer_id = v_actor and ta.group_id = v_lesson.group_id
      )
    )
    or public.has_grant(v_actor, 'attendance.approve', 'group', v_lesson.group_id)
    or public.has_grant(v_actor, 'attendance.approve', 'course', v_course_id)
    or public.has_grant(v_actor, 'attendance.approve', 'all', null)
  ) then
    raise exception 'not authorized: admin, assigned trainer, or attendance.approve grant required';
  end if;

  update public.attendance_records
    set approved_at = now(), approved_by = v_actor
    where lesson_id = p_lesson_id and approved_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

revoke all on function public.approve_lesson_attendance(uuid) from public;
grant execute on function public.approve_lesson_attendance(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Read paths for attendance.approve: lessons, their groups, and rosters
--    inside the granted group/course/all scope. Read-only; approval itself
--    remains the SECURITY DEFINER RPC above.
-- ---------------------------------------------------------------------------
drop policy if exists groups_supervisor_read on public.groups;
create policy groups_supervisor_read on public.groups
  for select to authenticated
  using (
    public.has_grant(auth.uid(), 'groups.view', 'group', groups.id)
    or public.has_grant(auth.uid(), 'groups.view', 'course', groups.course_id)
    or public.has_grant(auth.uid(), 'groups.view', 'all', null)
    or public.has_grant(auth.uid(), 'groups.manage', 'group', groups.id)
    or public.has_grant(auth.uid(), 'groups.manage', 'course', groups.course_id)
    or public.has_grant(auth.uid(), 'groups.manage', 'all', null)
    or public.has_grant(auth.uid(), 'attendance.approve', 'group', groups.id)
    or public.has_grant(auth.uid(), 'attendance.approve', 'course', groups.course_id)
    or public.has_grant(auth.uid(), 'attendance.approve', 'all', null)
  );

drop policy if exists lessons_supervisor_attendance_read on public.lessons;
create policy lessons_supervisor_attendance_read on public.lessons
  for select to authenticated
  using (
    public.has_grant(auth.uid(), 'attendance.approve', 'group', lessons.group_id)
    or exists (
      select 1 from public.groups g
      where g.id = lessons.group_id
        and (
          public.has_grant(auth.uid(), 'attendance.approve', 'course', g.course_id)
          or public.has_grant(auth.uid(), 'attendance.approve', 'all', null)
        )
    )
  );

drop policy if exists attendance_supervisor_approve_read on public.attendance_records;
create policy attendance_supervisor_approve_read on public.attendance_records
  for select to authenticated
  using (
    public.has_grant(auth.uid(), 'attendance.approve', 'group', attendance_records.group_id)
    or public.has_grant(auth.uid(), 'attendance.approve', 'all', null)
    or exists (
      select 1 from public.groups g
      where g.id = attendance_records.group_id
        and public.has_grant(auth.uid(), 'attendance.approve', 'course', g.course_id)
    )
  );
