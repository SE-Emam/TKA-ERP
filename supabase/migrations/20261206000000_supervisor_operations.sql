-- Supervisor operational actions: trainer assignment, student transfer, and
-- manual intake for an existing account. Every action is grant- and scope-bound
-- and remains default-deny for anyone else.
--
-- The administrator is still the only actor who grants or revokes grants and
-- roles. A supervisor with groups.manage cannot mint trainer roles implicitly;
-- it can only assign an account that already has the trainer role.

-- ---------------------------------------------------------------------------
-- 1. Trainer assignment: admin or groups.manage in the group/course/all scope.
--    Non-admin actors may not create the trainer role as a side effect.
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
    -- Only the administrator may create roles (03-roles-workflows-decisions).
    if not public.is_admin() then
      raise exception 'trainer_role_missing: الحساب المحدد لا يحمل دور مدرب معتمد';
    end if;
    insert into public.user_roles (user_id, role, granted_by)
      values (p_trainer_id, 'trainer', v_actor)
      on conflict do nothing;
  end if;

  -- Do not create duplicate active assignments for the same group/trainer.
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
-- 2. Transfer a student between groups of the same course.
--    Both the source and the target group must be inside the actor's
--    groups.manage scope. The previous membership is closed, never deleted.
-- ---------------------------------------------------------------------------
create or replace function public.transfer_student_group(
  p_membership_id uuid,
  p_target_group_id uuid
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_membership record;
  v_target record;
  v_new_membership uuid;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;

  select gm.*, g.course_id as source_course_id
    into v_membership
    from public.group_memberships gm
    join public.groups g on g.id = gm.group_id
    where gm.id = p_membership_id
    for update;

  if not found then raise exception 'membership_not_found: التسكين المحدد غير موجود'; end if;
  if v_membership.ended_at is not null then
    raise exception 'membership_not_active: التسكين المحدد منتهٍ بالفعل';
  end if;

  select * into v_target from public.groups where id = p_target_group_id;
  if not found then raise exception 'target_group_not_found: المجموعة الهدف غير موجودة'; end if;
  if v_target.status = 'closed' then
    raise exception 'target_group_closed: لا يمكن التسكين في مجموعة مغلقة';
  end if;
  if v_target.course_id <> v_membership.source_course_id then
    raise exception 'course_mismatch: النقل مسموح داخل نفس الكورس فقط';
  end if;
  if v_target.id = v_membership.group_id then
    raise exception 'same_group: الطالب مسكَّن بالفعل في هذه المجموعة';
  end if;

  if not (
    public.is_admin()
    or public.has_grant(v_actor, 'groups.manage', 'course', v_membership.source_course_id)
    or public.has_grant(v_actor, 'groups.manage', 'all', null)
    or (
      public.has_grant(v_actor, 'groups.manage', 'group', v_membership.group_id)
      and public.has_grant(v_actor, 'groups.manage', 'group', v_target.id)
    )
  ) then
    raise exception 'not authorized: groups.manage scope must cover both groups';
  end if;

  update public.group_memberships
    set ended_at = now()
    where id = p_membership_id and ended_at is null;

  -- A previous membership for the same enrollment/group may exist because the
  -- enrollment/group pair is unique across history. Reopen it instead of
  -- inserting a duplicate row.
  select id into v_new_membership
    from public.group_memberships
    where enrollment_id = v_membership.enrollment_id and group_id = v_target.id
    limit 1;

  if v_new_membership is not null then
    update public.group_memberships
      set ended_at = null,
          started_at = now(),
          assigned_by = v_actor
      where id = v_new_membership;
    return v_new_membership;
  end if;

  insert into public.group_memberships (
    group_id, enrollment_id, course_id, student_id, started_at, assigned_by
  ) values (
    v_target.id,
    v_membership.enrollment_id,
    v_membership.source_course_id,
    v_membership.student_id,
    now(),
    v_actor
  ) returning id into v_new_membership;

  return v_new_membership;
end $$;

revoke all on function public.transfer_student_group(uuid, uuid) from public;
grant execute on function public.transfer_student_group(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Manual intake for an existing account.
--    Creates a pending admission that the approved admission/placement flow
--    can then review. Creating the auth account itself needs a trusted server
--    endpoint (service role) and is intentionally not possible here.
-- ---------------------------------------------------------------------------
create or replace function public.create_manual_admission(
  p_applicant_user_id uuid,
  p_course_id uuid,
  p_kind text default 'student_course'
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_admission_id uuid;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;

  if not (
    public.is_admin()
    or public.has_grant(v_actor, 'admissions.review', 'admissions', null)
  ) then
    raise exception 'not authorized: admin or admissions.review grant required';
  end if;

  if p_kind <> 'student_course' then
    raise exception 'invalid_kind: التسجيل اليدوي مخصص لطلبات التحاق الطلاب فقط';
  end if;

  if p_course_id is null or not exists (select 1 from public.courses where id = p_course_id) then
    raise exception 'course_not_found: الكورس المحدد غير موجود';
  end if;

  if not exists (select 1 from public.profiles where id = p_applicant_user_id) then
    raise exception 'account_not_found: لا يوجد حساب مستخدم بهذا المعرف';
  end if;

  if exists (
    select 1 from public.admissions
    where applicant_user_id = p_applicant_user_id
      and course_id = p_course_id
      and status = 'pending'
  ) then
    raise exception 'duplicate_pending_admission: يوجد طلب قبول معلّق لهذا الحساب على نفس الكورس';
  end if;

  insert into public.admissions (
    applicant_user_id, kind, course_id, status, submitted_by
  ) values (
    p_applicant_user_id, 'student_course', p_course_id, 'pending', v_actor
  ) returning id into v_admission_id;

  return v_admission_id;
end $$;

revoke all on function public.create_manual_admission(uuid, uuid, text) from public;
grant execute on function public.create_manual_admission(uuid, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Read helpers for the supervisor desk. SECURITY DEFINER keeps the result
--    limited to the caller's groups.manage scope without opening new table-wide
--    read policies on profiles or trainer_assignments.
-- ---------------------------------------------------------------------------
create or replace function public.list_assignable_trainers()
returns table (trainer_id uuid, display_name text)
language sql stable security definer set search_path = public as $$
  select p.id as trainer_id, coalesce(p.display_name, p.id::text) as display_name
  from public.profiles p
  join public.user_roles r on r.user_id = p.id and r.role = 'trainer' and r.revoked_at is null
  where public.is_admin()
     or exists (
       select 1 from public.supervisor_grants g
       where g.supervisor_id = auth.uid()
         and g.permission_key = 'groups.manage'
         and g.revoked_at is null
     )
  order by display_name;
$$;

revoke all on function public.list_assignable_trainers() from public;
grant execute on function public.list_assignable_trainers() to authenticated;

create or replace function public.list_group_trainers(p_group_ids uuid[])
returns table (
  group_id uuid,
  assignment_id uuid,
  trainer_id uuid,
  trainer_name text,
  subject text
)
language sql stable security definer set search_path = public as $$
  select ta.group_id, ta.id, ta.trainer_id,
         coalesce(p.display_name, ta.trainer_id::text) as trainer_name, ta.subject
  from public.trainer_assignments ta
  join public.groups g on g.id = ta.group_id
  left join public.profiles p on p.id = ta.trainer_id
  where ta.ended_at is null
    and ta.group_id = any(p_group_ids)
    and (
      public.is_admin()
      or public.has_grant(auth.uid(), 'groups.manage', 'group', g.id)
      or public.has_grant(auth.uid(), 'groups.manage', 'course', g.course_id)
      or public.has_grant(auth.uid(), 'groups.manage', 'all', null)
    )
  order by ta.started_at desc;
$$;

revoke all on function public.list_group_trainers(uuid[]) from public;
grant execute on function public.list_group_trainers(uuid[]) to authenticated;

create or replace function public.list_group_members(p_group_id uuid)
returns table (
  membership_id uuid,
  enrollment_id uuid,
  student_id uuid,
  student_name text
)
language sql stable security definer set search_path = public as $$
  select gm.id, gm.enrollment_id, gm.student_id,
         coalesce(p.display_name, gm.student_id::text) as student_name
  from public.group_memberships gm
  join public.groups g on g.id = gm.group_id
  left join public.profiles p on p.id = gm.student_id
  where gm.group_id = p_group_id
    and gm.ended_at is null
    and (
      public.is_admin()
      or public.has_grant(auth.uid(), 'groups.manage', 'group', g.id)
      or public.has_grant(auth.uid(), 'groups.manage', 'course', g.course_id)
      or public.has_grant(auth.uid(), 'groups.manage', 'all', null)
    )
  order by coalesce(p.display_name, gm.student_id::text);
$$;

revoke all on function public.list_group_members(uuid) from public;
grant execute on function public.list_group_members(uuid) to authenticated;
