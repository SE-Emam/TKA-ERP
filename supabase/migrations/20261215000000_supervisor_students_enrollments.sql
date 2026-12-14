-- Supervisor delegation, part 2: students and enrollments.
--
-- Owner decision (2026-12-14): the administrator decides what a supervisor
-- may do, fully or narrowly. The first phase opened admissions, groups,
-- courses, trainers, attendance and finance. This migration closes the two
-- remaining domains the owner named: students and course enrollments.
--
-- Rules kept intact:
--   * only the administrator grants or revokes supervisor permissions;
--   * supervisor status alone still grants nothing;
--   * every write is a SECURITY DEFINER RPC with an explicit grant check, and
--     every read is scoped to the granted course (or the global grant);
--   * an `all` grant covers narrower checks (course/group/trainer), while a
--     narrow grant never widens to another scope.

-- ---------------------------------------------------------------------------
-- 1. has_grant: an active global grant satisfies any narrower scope check.
--    A course/group/trainer grant still matches only its own scope.
-- ---------------------------------------------------------------------------
create or replace function public.has_grant(
  p_user_id uuid,
  p_grant_key text,
  p_scope_type text,
  p_scope_id uuid default null
) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  if p_user_id is distinct from auth.uid() and not public.is_admin() then
    raise exception 'not authorized to query grants of another user'
      using errcode = '42501';
  end if;

  return
    public.is_admin()
    or exists (
      select 1 from public.supervisor_grants g
       where g.supervisor_id = p_user_id
         and g.permission_key = p_grant_key
         and g.revoked_at is null
         and (
           (g.scope_type = p_scope_type and g.scope_id is not distinct from p_scope_id)
           or (g.scope_type = 'all' and g.scope_id is null)
         )
    );
end;
$$;

revoke all on function public.has_grant(uuid, text, text, uuid) from public;
grant execute on function public.has_grant(uuid, text, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Grant allowlist: add the student/course read keys and the enrollment
--    write key, and validate the scope each key actually supports. The check
--    is server-side so a hand-crafted call cannot create a meaningless grant.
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
  v_scope_ok boolean := false;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if not public.is_admin() then raise exception 'not authorized: admin only'; end if;

  if p_permission_key not in (
    'admissions.review', 'groups.view', 'groups.manage', 'trainers.view',
    'trainers.manage', 'finance.view', 'finance.manage', 'operations.view',
    'archive.view', 'reports.view', 'permissions.view', 'courses.manage',
    'courses.view', 'attendance.approve', 'students.view', 'enrollments.view',
    'enrollments.manage'
  ) then
    raise exception 'invalid_grant_key: unapproved grant key %', p_permission_key;
  end if;

  if p_scope_type not in ('all', 'course', 'group', 'admissions', 'trainer') then
    raise exception 'invalid_scope_type: %', p_scope_type;
  end if;

  if p_scope_type in ('course', 'group', 'trainer') and p_scope_id is null then
    raise exception 'scope_id_required: % scope needs a concrete id', p_scope_type;
  end if;
  if p_scope_type in ('all', 'admissions') and p_scope_id is not null then
    raise exception 'scope_id_forbidden: % scope is domain-wide', p_scope_type;
  end if;

  v_scope_ok := case
    when p_permission_key = 'admissions.review' then p_scope_type = 'admissions'
    when p_permission_key in ('groups.view', 'groups.manage') then p_scope_type in ('all', 'course', 'group')
    when p_permission_key = 'trainers.view' then p_scope_type in ('all', 'trainer')
    when p_permission_key = 'attendance.approve' then p_scope_type in ('all', 'course', 'group')
    when p_permission_key in ('finance.view', 'finance.manage') then p_scope_type in ('all', 'course')
    when p_permission_key in ('students.view', 'enrollments.view', 'enrollments.manage') then p_scope_type in ('all', 'course')
    when p_permission_key in ('trainers.manage', 'courses.manage', 'courses.view',
                              'operations.view', 'archive.view', 'reports.view',
                              'permissions.view') then p_scope_type = 'all'
    else false
  end;

  if not v_scope_ok then
    raise exception 'invalid_scope_for_key: % does not support % scope',
      p_permission_key, p_scope_type;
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
-- 3. Read surface: enrollments with student, course and current group.
--    Gated by students.view, enrollments.view, or enrollments.manage; each
--    row is filtered to the courses covered by the grant.
-- ---------------------------------------------------------------------------
create or replace function public.list_supervisor_enrollments()
returns table (
  enrollment_id uuid,
  student_id uuid,
  student_name text,
  course_id uuid,
  course_title text,
  status public.enrollment_status,
  started_at timestamptz,
  group_id uuid,
  group_code text,
  membership_id uuid
)
language plpgsql stable security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'not authenticated'; end if;

  if not (
    public.is_admin()
    or exists (
      select 1 from public.supervisor_grants g
      where g.supervisor_id = v_actor
        and g.revoked_at is null
        and g.permission_key in ('students.view', 'enrollments.view', 'enrollments.manage')
        and (
          g.scope_type = 'all'
          or g.scope_type = 'course'
        )
    )
  ) then
    raise exception 'not authorized: students.view or enrollments.* grant required';
  end if;

  return query
    select
      e.id,
      e.student_id,
      coalesce(p.display_name, e.student_id::text),
      e.course_id,
      c.title,
      e.status,
      e.started_at,
      gm.group_id,
      gr.code,
      gm.id
    from public.enrollments e
    join public.courses c on c.id = e.course_id
    left join public.profiles p on p.id = e.student_id
    left join lateral (
      select m.id, m.group_id
      from public.group_memberships m
      where m.enrollment_id = e.id and m.ended_at is null
      order by m.started_at desc
      limit 1
    ) gm on true
    left join public.groups gr on gr.id = gm.group_id
    where public.is_admin()
       or public.has_grant(v_actor, 'students.view', 'course', e.course_id)
       or public.has_grant(v_actor, 'enrollments.view', 'course', e.course_id)
       or public.has_grant(v_actor, 'enrollments.manage', 'course', e.course_id)
    order by c.title, coalesce(p.display_name, e.student_id::text);
end $$;

revoke all on function public.list_supervisor_enrollments() from public;
grant execute on function public.list_supervisor_enrollments() to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Enroll an existing student account in a course.
--    Creating a brand-new login still needs a trusted server endpoint; this
--    RPC only links an account that already exists and holds the student role.
-- ---------------------------------------------------------------------------
create or replace function public.enroll_student_in_course(
  p_student_id uuid,
  p_course_id uuid
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_course record;
  v_enrollment_id uuid;
  v_status public.enrollment_status;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;

  if not public.has_grant(v_actor, 'enrollments.manage', 'course', p_course_id) then
    raise exception 'not authorized: enrollments.manage scope must cover this course';
  end if;

  select * into v_course from public.courses where id = p_course_id;
  if not found then
    raise exception 'course_not_found: الكورس المحدد غير موجود';
  end if;

  if p_student_id is null or not exists (select 1 from public.profiles where id = p_student_id) then
    raise exception 'account_not_found: لا يوجد حساب مستخدم بهذا المعرف';
  end if;
  if not exists (
    select 1 from public.user_roles
    where user_id = p_student_id and role = 'student' and revoked_at is null
  ) then
    raise exception 'student_role_required: الحساب لا يحمل دور طالب نشط';
  end if;

  if exists (
    select 1 from public.enrollments
    where student_id = p_student_id
      and course_id = p_course_id
      and status in ('pending', 'active', 'suspended')
  ) then
    raise exception 'enrollment_exists: يوجد تسجيل مفتوح بالفعل لهذا الطالب في الكورس';
  end if;

  v_status := case when v_course.mode = 'free' then 'active' else 'pending' end;

  insert into public.enrollments (student_id, course_id, status, started_at)
    values (
      p_student_id,
      p_course_id,
      v_status,
      case when v_status = 'active' then now() else null end
    )
    returning id into v_enrollment_id;

  return v_enrollment_id;
end $$;

revoke all on function public.enroll_student_in_course(uuid, uuid) from public;
grant execute on function public.enroll_student_in_course(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Move an enrollment through its lifecycle. The enum is validated before
--    the update so the caller sees a readable message, not a cast error.
-- ---------------------------------------------------------------------------
create or replace function public.set_enrollment_status(
  p_enrollment_id uuid,
  p_status text
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_enrollment record;
  v_status public.enrollment_status;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;

  select * into v_enrollment from public.enrollments where id = p_enrollment_id for update;
  if not found then
    raise exception 'enrollment_not_found: التسجيل المحدد غير موجود';
  end if;

  if not public.has_grant(v_actor, 'enrollments.manage', 'course', v_enrollment.course_id) then
    raise exception 'not authorized: enrollments.manage scope must cover this enrollment';
  end if;

  if p_status is null or p_status not in ('pending', 'active', 'suspended', 'withdrawn', 'completed') then
    raise exception 'invalid_status: % (allowed: pending, active, suspended, withdrawn, completed)',
      coalesce(p_status, 'null');
  end if;
  v_status := p_status::public.enrollment_status;

  update public.enrollments
    set status = v_status,
        started_at = case
          when v_status = 'active' then coalesce(started_at, now())
          else started_at
        end,
        ended_at = case
          when v_status in ('withdrawn', 'completed') then coalesce(ended_at, now())
          else null
        end
    where id = p_enrollment_id;
end $$;

revoke all on function public.set_enrollment_status(uuid, text) from public;
grant execute on function public.set_enrollment_status(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Place an enrollment in a group. Requires groups.manage on the group (an
--    `all` grant cascades, a course grant covers its groups). Transfers of an
--    already-placed student stay in transfer_student_group.
-- ---------------------------------------------------------------------------
create or replace function public.place_student_in_group(
  p_enrollment_id uuid,
  p_group_id uuid
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_enrollment record;
  v_group record;
  v_active_membership uuid;
  v_active_group uuid;
  v_membership_id uuid;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;

  select * into v_enrollment from public.enrollments where id = p_enrollment_id for update;
  if not found then
    raise exception 'enrollment_not_found: التسجيل المحدد غير موجود';
  end if;
  if v_enrollment.status not in ('pending', 'active') then
    raise exception 'enrollment_not_placeable: لا يمكن تسكين تسجيل بحالة %', v_enrollment.status;
  end if;

  select * into v_group from public.groups where id = p_group_id;
  if not found then
    raise exception 'group_not_found: المجموعة المحددة غير موجودة';
  end if;
  if v_group.status = 'closed' then
    raise exception 'group_closed: لا يمكن التسكين في مجموعة مغلقة';
  end if;
  if v_group.course_id <> v_enrollment.course_id then
    raise exception 'course_mismatch: المجموعة لا تنتمي إلى كورس التسجيل';
  end if;

  if not (
    public.has_grant(v_actor, 'groups.manage', 'group', p_group_id)
    or public.has_grant(v_actor, 'groups.manage', 'course', v_group.course_id)
  ) then
    raise exception 'not authorized: groups.manage scope must cover this group';
  end if;

  select gm.id, gm.group_id into v_active_membership, v_active_group
    from public.group_memberships gm
    where gm.enrollment_id = p_enrollment_id and gm.ended_at is null
    order by gm.started_at desc
    limit 1;

  if v_active_membership is not null then
    if v_active_group = p_group_id then
      return v_active_membership;
    end if;
    raise exception 'student_already_in_group: الطالب مسكَّن بالفعل في مجموعة أخرى، استخدم نقل الطالب';
  end if;

  -- The enrollment/group pair is unique across history; reopen the previous
  -- row instead of inserting a duplicate.
  select id into v_membership_id
    from public.group_memberships
    where enrollment_id = p_enrollment_id and group_id = p_group_id
    limit 1;

  if v_membership_id is not null then
    update public.group_memberships
      set ended_at = null, started_at = now(), assigned_by = v_actor
      where id = v_membership_id;
    return v_membership_id;
  end if;

  insert into public.group_memberships (
    group_id, enrollment_id, course_id, student_id, started_at, assigned_by
  ) values (
    p_group_id, p_enrollment_id, v_enrollment.course_id, v_enrollment.student_id, now(), v_actor
  ) returning id into v_membership_id;

  return v_membership_id;
end $$;

revoke all on function public.place_student_in_group(uuid, uuid) from public;
grant execute on function public.place_student_in_group(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Read policies (defense in depth for direct PostgREST reads).
--    Writes remain RPC-only.
-- ---------------------------------------------------------------------------
drop policy if exists enrollments_supervisor_ops_read on public.enrollments;
create policy enrollments_supervisor_ops_read on public.enrollments
  for select to authenticated
  using (
    public.has_grant(auth.uid(), 'enrollments.view', 'course', course_id)
    or public.has_grant(auth.uid(), 'enrollments.manage', 'course', course_id)
    or public.has_grant(auth.uid(), 'students.view', 'course', course_id)
  );

drop policy if exists courses_supervisor_enrollment_read on public.courses;
create policy courses_supervisor_enrollment_read on public.courses
  for select to authenticated
  using (
    public.has_grant(auth.uid(), 'enrollments.view', 'course', id)
    or public.has_grant(auth.uid(), 'enrollments.manage', 'course', id)
    or public.has_grant(auth.uid(), 'students.view', 'course', id)
  );

-- Resolve a group's course without going through the groups RLS policy (which
-- itself consults group_memberships for students). SECURITY DEFINER keeps the
-- policy acyclic while `has_grant` still enforces identity and scope.
create or replace function public.has_group_grant(p_group_id uuid, p_grant_key text)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.groups g
    where g.id = p_group_id
      and (
        public.has_grant(auth.uid(), p_grant_key, 'group', g.id)
        or public.has_grant(auth.uid(), p_grant_key, 'course', g.course_id)
      )
  );
$$;

revoke all on function public.has_group_grant(uuid, text) from public;
grant execute on function public.has_group_grant(uuid, text) to authenticated;

drop policy if exists group_memberships_supervisor_read on public.group_memberships;
create policy group_memberships_supervisor_read on public.group_memberships
  for select to authenticated
  using (
    public.has_group_grant(group_id, 'groups.view')
    or public.has_group_grant(group_id, 'groups.manage')
  );

-- Documented boundary: a new login cannot be created from a browser session.
-- `enroll_student_in_course` therefore accepts only an existing student
-- account, and the supervisor UI states that limit instead of faking success.
