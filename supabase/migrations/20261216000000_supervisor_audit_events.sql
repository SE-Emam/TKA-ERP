-- Append-only audit helper for privileged RPCs. Call sites write events inside
-- the same transaction as the domain change; no generic row payload triggers.

create or replace function public.log_audit_event(
  p_action_key text,
  p_subject_type text,
  p_subject_id uuid,
  p_metadata jsonb default '{}'::jsonb
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_action_key is null or p_action_key !~ '^[a-z][a-z0-9_.]{1,79}$' then
    raise exception 'invalid audit action key' using errcode = '22023';
  end if;
  if p_subject_type is null or p_subject_type !~ '^[a-z][a-z0-9_]{1,39}$' then
    raise exception 'invalid audit subject type' using errcode = '22023';
  end if;
  if p_metadata is null or jsonb_typeof(p_metadata) <> 'object' or p_metadata <> '{}'::jsonb then
    raise exception 'audit metadata must be empty; sensitive values are prohibited' using errcode = '22023';
  end if;

  insert into public.audit_events (actor_id, action_key, subject_type, subject_id, metadata)
  values (auth.uid(), p_action_key, p_subject_type, p_subject_id, '{}'::jsonb);
end;
$$;

revoke all on function public.log_audit_event(text, text, uuid, jsonb) from public, anon, authenticated;

-- Recreate the manual-admission RPC with an explicit business event. Because
-- both writes share the caller's transaction, any failure rolls back both.
create or replace function public.create_manual_admission(
  p_applicant_user_id uuid,
  p_course_id uuid,
  p_kind text default 'student_course'
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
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

  perform public.log_audit_event('admissions.create_manual', 'admission', v_admission_id, '{}'::jsonb);
  return v_admission_id;
end;
$$;

revoke all on function public.create_manual_admission(uuid, uuid, text) from public;
grant execute on function public.create_manual_admission(uuid, uuid, text) to authenticated;

create or replace function public.assign_trainer_role(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if p_user_id is null then raise exception 'account_not_found'; end if;
  if not (
    public.is_admin()
    or public.has_grant(v_actor, 'trainers.manage', 'all', null)
  ) then
    raise exception 'not authorized: admin or trainers.manage grant required';
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'account_not_found';
  end if;
  if p_user_id = v_actor and not public.is_admin() then
    raise exception 'self_role_assignment_forbidden: لا يمكن للمشرف منح نفسه دور مدرب';
  end if;
  if not exists (
    select 1 from public.user_roles
     where user_id = p_user_id and role = 'trainer' and revoked_at is null
  ) then
    insert into public.user_roles (user_id, role, granted_by)
    values (p_user_id, 'trainer', v_actor)
    on conflict do nothing;
    perform public.log_audit_event('trainers.role_grant', 'user_role', p_user_id, '{}'::jsonb);
  end if;
end;
$$;

revoke all on function public.assign_trainer_role(uuid) from public;
grant execute on function public.assign_trainer_role(uuid) to authenticated;

create or replace function public.create_course(
  p_title text,
  p_slug text,
  p_program_id uuid default null,
  p_mode text default 'approval_required'
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_course_id uuid;
  v_program_id uuid := p_program_id;
  v_mode public.course_mode;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if not (public.is_admin() or public.has_grant(v_actor, 'courses.manage', 'all', null)) then
    raise exception 'not authorized: admin or courses.manage grant required';
  end if;
  if coalesce(btrim(p_title), '') = '' then raise exception 'invalid_title'; end if;
  if coalesce(btrim(p_slug), '') = '' then raise exception 'invalid_slug'; end if;
  if p_mode is null or p_mode not in ('approval_required', 'free') then
    raise exception 'invalid_mode: %', coalesce(p_mode, 'null');
  end if;
  v_mode := p_mode::public.course_mode;
  if v_program_id is null then
    select id into v_program_id from public.programs order by created_at limit 1;
  elsif not exists (select 1 from public.programs where id = v_program_id) then
    raise exception 'program_not_found';
  end if;
  if exists (select 1 from public.courses where slug = btrim(p_slug)) then
    raise exception 'slug_taken';
  end if;
  insert into public.courses (title, slug, program_id, mode, published)
  values (btrim(p_title), btrim(p_slug), v_program_id, v_mode, true)
  returning id into v_course_id;
  perform public.log_audit_event('courses.create', 'course', v_course_id, '{}'::jsonb);
  return v_course_id;
end;
$$;

revoke all on function public.create_course(text, text, uuid, text) from public;
grant execute on function public.create_course(text, text, uuid, text) to authenticated;

create or replace function public.assign_trainer_to_group(
  p_group_id uuid,
  p_trainer_id uuid,
  p_subject text default 'Computer Science'
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_course_id uuid;
  v_assignment_id uuid;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  select course_id into v_course_id from public.groups where id = p_group_id;
  if v_course_id is null then raise exception 'group_not_found'; end if;
  if not (
    public.is_admin()
    or public.has_grant(v_actor, 'groups.manage', 'group', p_group_id)
    or public.has_grant(v_actor, 'groups.manage', 'course', v_course_id)
    or public.has_grant(v_actor, 'groups.manage', 'all', null)
    or public.has_grant(v_actor, 'trainers.manage', 'all', null)
  ) then raise exception 'not authorized: trainer assignment grant required'; end if;
  if not exists (select 1 from public.profiles where id = p_trainer_id) then raise exception 'trainer_not_found'; end if;
  if not exists (
    select 1 from public.user_roles where user_id = p_trainer_id and role = 'trainer' and revoked_at is null
  ) then
    if not public.is_admin() and not public.has_grant(v_actor, 'trainers.manage', 'all', null) then
      raise exception 'trainer_role_missing';
    end if;
    insert into public.user_roles (user_id, role, granted_by) values (p_trainer_id, 'trainer', v_actor)
    on conflict do nothing;
  end if;
  select id into v_assignment_id from public.trainer_assignments
   where group_id = p_group_id and trainer_id = p_trainer_id and ended_at is null limit 1;
  if v_assignment_id is not null then return v_assignment_id; end if;
  if not (
    public.is_admin()
    or public.has_grant(v_actor, 'groups.manage', 'group', p_group_id)
    or public.has_grant(v_actor, 'groups.manage', 'course', v_course_id)
    or public.has_grant(v_actor, 'groups.manage', 'all', null)
  ) then raise exception 'not authorized: groups.manage required to assign trainer'; end if;
  insert into public.trainer_assignments (group_id, trainer_id, subject, assigned_by)
  values (p_group_id, p_trainer_id, trim(p_subject), v_actor)
  returning id into v_assignment_id;
  perform public.log_audit_event('trainers.assign_group', 'trainer_assignment', v_assignment_id, '{}'::jsonb);
  return v_assignment_id;
end;
$$;

revoke all on function public.assign_trainer_to_group(uuid, uuid, text) from public;
grant execute on function public.assign_trainer_to_group(uuid, uuid, text) to authenticated;

create or replace function public.enroll_student_in_course(
  p_student_id uuid,
  p_course_id uuid
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_course public.courses%rowtype;
  v_enrollment_id uuid;
  v_status public.enrollment_status;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if not public.has_grant(v_actor, 'enrollments.manage', 'course', p_course_id) then
    raise exception 'not authorized: enrollments.manage scope must cover this course';
  end if;
  select * into v_course from public.courses where id = p_course_id;
  if not found then raise exception 'course_not_found'; end if;
  if p_student_id is null or not exists (select 1 from public.profiles where id = p_student_id) then
    raise exception 'account_not_found';
  end if;
  if not exists (select 1 from public.user_roles where user_id = p_student_id and role = 'student' and revoked_at is null) then
    raise exception 'student_role_required';
  end if;
  if exists (
    select 1 from public.enrollments where student_id = p_student_id and course_id = p_course_id
      and status in ('pending', 'active', 'suspended')
  ) then raise exception 'enrollment_exists'; end if;
  v_status := case when v_course.mode = 'free' then 'active' else 'pending' end;
  insert into public.enrollments (student_id, course_id, status, started_at)
  values (p_student_id, p_course_id, v_status, case when v_status = 'active' then now() else null end)
  returning id into v_enrollment_id;
  perform public.log_audit_event('enrollments.create', 'enrollment', v_enrollment_id, '{}'::jsonb);
  return v_enrollment_id;
end;
$$;

revoke all on function public.enroll_student_in_course(uuid, uuid) from public;
grant execute on function public.enroll_student_in_course(uuid, uuid) to authenticated;

create or replace function public.set_enrollment_status(
  p_enrollment_id uuid,
  p_status text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_enrollment public.enrollments%rowtype;
  v_status public.enrollment_status;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  select * into v_enrollment from public.enrollments where id = p_enrollment_id for update;
  if not found then raise exception 'enrollment_not_found'; end if;
  if not public.has_grant(v_actor, 'enrollments.manage', 'course', v_enrollment.course_id) then
    raise exception 'not authorized: enrollments.manage scope must cover this enrollment';
  end if;
  if p_status is null or p_status not in ('pending', 'active', 'suspended', 'withdrawn', 'completed') then
    raise exception 'invalid_status';
  end if;
  v_status := p_status::public.enrollment_status;
  update public.enrollments set status = v_status,
    started_at = case when v_status = 'active' then coalesce(started_at, now()) else started_at end,
    ended_at = case when v_status in ('withdrawn', 'completed') then coalesce(ended_at, now()) else null end
  where id = p_enrollment_id;
  perform public.log_audit_event('enrollments.status_change', 'enrollment', p_enrollment_id, '{}'::jsonb);
end;
$$;

revoke all on function public.set_enrollment_status(uuid, text) from public;
grant execute on function public.set_enrollment_status(uuid, text) to authenticated;

create or replace function public.place_student_in_group(
  p_enrollment_id uuid,
  p_group_id uuid
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_enrollment public.enrollments%rowtype;
  v_group public.groups%rowtype;
  v_membership_id uuid;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  select * into v_enrollment from public.enrollments where id = p_enrollment_id for update;
  if not found then raise exception 'enrollment_not_found'; end if;
  if v_enrollment.status not in ('pending', 'active') then raise exception 'enrollment_not_placeable'; end if;
  select * into v_group from public.groups where id = p_group_id;
  if not found then raise exception 'group_not_found'; end if;
  if v_group.status = 'closed' then raise exception 'group_closed'; end if;
  if v_group.course_id <> v_enrollment.course_id then raise exception 'course_mismatch'; end if;
  if not (
    public.has_grant(v_actor, 'groups.manage', 'group', p_group_id)
    or public.has_grant(v_actor, 'groups.manage', 'course', v_group.course_id)
  ) then raise exception 'not authorized: groups.manage scope must cover this group'; end if;
  select id into v_membership_id from public.group_memberships
   where enrollment_id = p_enrollment_id and group_id = p_group_id limit 1;
  if v_membership_id is null then
    insert into public.group_memberships (group_id, enrollment_id, course_id, student_id, started_at, assigned_by)
    values (p_group_id, p_enrollment_id, v_enrollment.course_id, v_enrollment.student_id, now(), v_actor)
    returning id into v_membership_id;
  else
    update public.group_memberships set ended_at = null, started_at = now(), assigned_by = v_actor
     where id = v_membership_id;
  end if;
  perform public.log_audit_event('enrollments.place_group', 'enrollment', p_enrollment_id, '{}'::jsonb);
  return v_membership_id;
end;
$$;

revoke all on function public.place_student_in_group(uuid, uuid) from public;
grant execute on function public.place_student_in_group(uuid, uuid) to authenticated;

create or replace function public.assign_trainer_to_group(
  p_group_id uuid,
  p_trainer_id uuid,
  p_subject text default 'Computer Science'
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_course_id uuid;
  v_assignment_id uuid;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  select course_id into v_course_id from public.groups where id = p_group_id;
  if v_course_id is null then raise exception 'group_not_found'; end if;
  if not (
    public.is_admin()
    or public.has_grant(v_actor, 'groups.manage', 'group', p_group_id)
    or public.has_grant(v_actor, 'groups.manage', 'course', v_course_id)
    or public.has_grant(v_actor, 'groups.manage', 'all', null)
    or public.has_grant(v_actor, 'trainers.manage', 'all', null)
  ) then raise exception 'not authorized: trainer assignment grant required'; end if;
  if not exists (select 1 from public.profiles where id = p_trainer_id) then raise exception 'trainer_not_found'; end if;
  if not exists (select 1 from public.user_roles where user_id = p_trainer_id and role = 'trainer' and revoked_at is null) then
    if not public.is_admin() and not public.has_grant(v_actor, 'trainers.manage', 'all', null) then raise exception 'trainer_role_missing'; end if;
    insert into public.user_roles (user_id, role, granted_by) values (p_trainer_id, 'trainer', v_actor) on conflict do nothing;
    if found then
      perform public.log_audit_event('trainers.role_grant', 'user_role', p_trainer_id, '{}'::jsonb);
    end if;
  end if;
  select id into v_assignment_id from public.trainer_assignments where group_id = p_group_id and trainer_id = p_trainer_id and ended_at is null limit 1;
  if v_assignment_id is not null then return v_assignment_id; end if;
  insert into public.trainer_assignments (group_id, trainer_id, subject, assigned_by)
  values (p_group_id, p_trainer_id, trim(p_subject), v_actor) returning id into v_assignment_id;
  perform public.log_audit_event('trainers.assign_group', 'trainer_assignment', v_assignment_id, '{}'::jsonb);
  return v_assignment_id;
end;
$$;

revoke all on function public.assign_trainer_to_group(uuid, uuid, text) from public;
grant execute on function public.assign_trainer_to_group(uuid, uuid, text) to authenticated;

create or replace function public.transfer_student_group(
  p_membership_id uuid,
  p_target_group_id uuid
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_membership record;
  v_target public.groups%rowtype;
  v_new_membership uuid;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  select gm.*, g.course_id as source_course_id into v_membership
    from public.group_memberships gm join public.groups g on g.id = gm.group_id
   where gm.id = p_membership_id for update;
  if not found then raise exception 'membership_not_found'; end if;
  if v_membership.ended_at is not null then raise exception 'membership_not_active'; end if;
  select * into v_target from public.groups where id = p_target_group_id;
  if not found then raise exception 'target_group_not_found'; end if;
  if v_target.status = 'closed' then raise exception 'target_group_closed'; end if;
  if v_target.course_id <> v_membership.source_course_id then raise exception 'course_mismatch'; end if;
  if v_target.id = v_membership.group_id then raise exception 'same_group'; end if;
  if not (
    public.is_admin()
    or public.has_grant(v_actor, 'groups.manage', 'course', v_membership.source_course_id)
    or public.has_grant(v_actor, 'groups.manage', 'all', null)
    or (public.has_grant(v_actor, 'groups.manage', 'group', v_membership.group_id)
        and public.has_grant(v_actor, 'groups.manage', 'group', v_target.id))
  ) then raise exception 'not authorized: groups.manage scope must cover both groups'; end if;
  update public.group_memberships set ended_at = now() where id = p_membership_id and ended_at is null;
  select id into v_new_membership from public.group_memberships
   where enrollment_id = v_membership.enrollment_id and group_id = v_target.id limit 1;
  if v_new_membership is not null then
    update public.group_memberships set ended_at = null, started_at = now(), assigned_by = v_actor where id = v_new_membership;
  else
    insert into public.group_memberships (group_id, enrollment_id, course_id, student_id, started_at, assigned_by)
    values (v_target.id, v_membership.enrollment_id, v_membership.source_course_id, v_membership.student_id, now(), v_actor)
    returning id into v_new_membership;
  end if;
  perform public.log_audit_event('groups.transfer_student', 'group_membership', v_new_membership, '{}'::jsonb);
  return v_new_membership;
end;
$$;

revoke all on function public.transfer_student_group(uuid, uuid) from public;
grant execute on function public.transfer_student_group(uuid, uuid) to authenticated;

create or replace function public.approve_lesson_attendance(p_lesson_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_lesson public.lessons%rowtype;
  v_course_id uuid;
  v_count integer;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  select * into v_lesson from public.lessons where id = p_lesson_id;
  if not found then raise exception 'lesson not found'; end if;
  select course_id into v_course_id from public.groups where id = v_lesson.group_id;
  if not (
    public.is_admin()
    or (public.is_trainer() and exists (
      select 1 from public.trainer_assignments ta where ta.trainer_id = v_actor and ta.group_id = v_lesson.group_id
    ))
    or public.has_grant(v_actor, 'attendance.approve', 'group', v_lesson.group_id)
    or public.has_grant(v_actor, 'attendance.approve', 'course', v_course_id)
    or public.has_grant(v_actor, 'attendance.approve', 'all', null)
  ) then raise exception 'not authorized: admin, assigned trainer, or attendance.approve grant required'; end if;
  update public.attendance_records set approved_at = now(), approved_by = v_actor
   where lesson_id = p_lesson_id and approved_at is null;
  get diagnostics v_count = row_count;
  if v_count > 0 then
    perform public.log_audit_event('attendance.approve', 'lesson', p_lesson_id, '{}'::jsonb);
  end if;
  return v_count;
end;
$$;

revoke all on function public.approve_lesson_attendance(uuid) from public;
grant execute on function public.approve_lesson_attendance(uuid) to authenticated;

create or replace function public.create_manual_due(
  p_enrollment_id uuid,
  p_amount_minor bigint,
  p_currency text,
  p_due_on date,
  p_subscription_period text default 'monthly'
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_course_id uuid;
  v_subscription_id uuid;
  v_due_id uuid;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  select course_id into v_course_id from public.enrollments where id = p_enrollment_id;
  if v_course_id is null then raise exception 'enrollment_not_found'; end if;
  if not (
    public.is_admin()
    or public.has_grant(v_actor, 'finance.manage', 'course', v_course_id)
    or public.has_grant(v_actor, 'finance.manage', 'all', null)
    or public.has_grant(v_actor, 'finance.dues', 'all', null)
  ) then raise exception 'not authorized: finance.manage grant required'; end if;
  if p_amount_minor <= 0 then raise exception 'invalid_amount'; end if;
  if p_currency not in ('EGP', 'SAR', 'AED') then raise exception 'invalid_currency'; end if;
  if p_due_on is null then raise exception 'due_date_required'; end if;
  if p_subscription_period is null then raise exception 'invalid_period'; end if;
  begin
    perform p_subscription_period::public.subscription_period;
  exception when others then raise exception 'invalid_period';
  end;
  select id into v_subscription_id
    from public.subscriptions
   where enrollment_id = p_enrollment_id and amount_minor = p_amount_minor and currency = p_currency
   order by created_at desc limit 1;
  if v_subscription_id is null then
    insert into public.subscriptions (enrollment_id, amount_minor, currency, period, starts_on, created_by)
    values (p_enrollment_id, p_amount_minor, p_currency, p_subscription_period::public.subscription_period, p_due_on, v_actor)
    returning id into v_subscription_id;
  end if;
  if exists (select 1 from public.dues where subscription_id = v_subscription_id and due_on = p_due_on) then
    raise exception 'duplicate_due';
  end if;
   insert into public.dues (subscription_id, due_on, amount_minor, currency, created_by)
   values (v_subscription_id, p_due_on, p_amount_minor, p_currency, v_actor)
  returning id into v_due_id;
  perform public.log_audit_event('finance.due_create', 'due', v_due_id, '{}'::jsonb);
  return v_due_id;
end;
$$;

revoke all on function public.create_manual_due(uuid, bigint, text, date, text) from public;
grant execute on function public.create_manual_due(uuid, bigint, text, date, text) to authenticated;

create or replace function public.record_payment(
  p_due_id uuid,
  p_amount_minor bigint,
  p_currency text,
  p_method text,
  p_idempotency_key text,
  p_collected_by uuid default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_due record;
  v_payment_id uuid;
  v_method public.payment_method;
  v_course_id uuid;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  select e.course_id into v_course_id from public.dues d
    join public.subscriptions s on s.id = d.subscription_id
    join public.enrollments e on e.id = s.enrollment_id where d.id = p_due_id;
  if v_course_id is null then raise exception 'due not found'; end if;
  if not (public.is_admin()
    or public.has_grant(v_actor, 'finance.manage', 'course', v_course_id)
    or public.has_grant(v_actor, 'finance.manage', 'all', null)
    or public.has_grant(v_actor, 'finance.payments', 'finance', null)) then
    raise exception 'not authorized';
  end if;
  if p_collected_by is not null and p_collected_by <> v_actor and not public.is_admin() then
    raise exception 'not authorized: collected_by must be the acting user';
  end if;
  select id into v_payment_id from public.payments where idempotency_key = p_idempotency_key;
  if v_payment_id is not null then return v_payment_id; end if;
  if p_method in ('branch_cash', 'cash') then v_method := 'branch_cash'::public.payment_method;
  elsif p_method in ('wallet', 'vodafone_cash') then v_method := 'wallet'::public.payment_method;
  elsif p_method = 'bank_transfer' then v_method := 'bank_transfer'::public.payment_method;
  elsif p_method = 'instapay' then v_method := 'instapay'::public.payment_method;
  else raise exception 'invalid payment method: %', p_method; end if;
  select d.* into v_due from public.dues d where d.id = p_due_id for update;
  if not found then raise exception 'due not found'; end if;
  if exists (select 1 from public.payments where due_id = p_due_id) then raise exception 'due already paid'; end if;
  if p_amount_minor <> v_due.amount_minor then raise exception 'amount mismatch'; end if;
  if length(p_currency) <> 3 then raise exception 'invalid currency code'; end if;
  if p_currency <> v_due.currency then raise exception 'currency mismatch'; end if;
  insert into public.payments (due_id, amount_minor, currency, method, paid_at, collected_by, idempotency_key)
  values (p_due_id, p_amount_minor, p_currency, v_method, now(), coalesce(p_collected_by, v_actor), p_idempotency_key)
  returning id into v_payment_id;
  perform public.log_audit_event('finance.payment_record', 'payment', v_payment_id, '{}'::jsonb);
  return v_payment_id;
end;
$$;

revoke all on function public.record_payment(uuid, bigint, text, text, text, uuid) from public;
grant execute on function public.record_payment(uuid, bigint, text, text, text, uuid) to authenticated;

create or replace function public.admin_grant_supervisor_permission(
  p_supervisor_id uuid,
  p_permission_key text,
  p_scope_type text,
  p_scope_id uuid default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_grant_id uuid;
  v_scope_ok boolean := false;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if not public.is_admin() then raise exception 'not authorized: admin only'; end if;
  if p_permission_key not in (
    'admissions.review', 'groups.view', 'groups.manage', 'trainers.view', 'trainers.manage',
    'finance.view', 'finance.manage', 'operations.view', 'archive.view', 'reports.view',
    'permissions.view', 'courses.manage', 'courses.view', 'attendance.approve', 'students.view',
    'enrollments.view', 'enrollments.manage'
  ) then raise exception 'invalid_grant_key: unapproved grant key %', p_permission_key; end if;
  if p_scope_type is null or p_scope_type not in ('all', 'course', 'group', 'admissions', 'trainer') then raise exception 'invalid_scope_type'; end if;
  if p_scope_type in ('course', 'group', 'trainer') and p_scope_id is null then raise exception 'scope_id_required'; end if;
  if p_scope_type in ('all', 'admissions') and p_scope_id is not null then raise exception 'scope_id_forbidden'; end if;
  v_scope_ok := case
    when p_permission_key = 'admissions.review' then p_scope_type = 'admissions'
    when p_permission_key in ('groups.view', 'groups.manage') then p_scope_type in ('all', 'course', 'group')
    when p_permission_key = 'trainers.view' then p_scope_type in ('all', 'trainer')
    when p_permission_key = 'attendance.approve' then p_scope_type in ('all', 'course', 'group')
    when p_permission_key in ('finance.view', 'finance.manage') then p_scope_type in ('all', 'course')
    when p_permission_key in ('students.view', 'enrollments.view', 'enrollments.manage') then p_scope_type in ('all', 'course')
    else p_scope_type = 'all'
  end;
  if not v_scope_ok then raise exception 'invalid_scope_for_key: % does not support % scope', p_permission_key, p_scope_type; end if;
  if not exists (select 1 from public.user_roles where user_id = p_supervisor_id and role = 'supervisor' and revoked_at is null) then
    insert into public.user_roles (user_id, role, granted_by) values (p_supervisor_id, 'supervisor', v_actor) on conflict do nothing;
  end if;
  update public.supervisor_grants set revoked_at = now()
   where supervisor_id = p_supervisor_id and permission_key = p_permission_key
     and scope_type = p_scope_type and scope_id is not distinct from p_scope_id and revoked_at is null;
  insert into public.supervisor_grants (supervisor_id, permission_key, scope_type, scope_id, granted_by)
  values (p_supervisor_id, p_permission_key, p_scope_type, p_scope_id, v_actor) returning id into v_grant_id;
  perform public.log_audit_event('supervisor.grant_create', 'supervisor_grant', v_grant_id, '{}'::jsonb);
  return v_grant_id;
end;
$$;

revoke all on function public.admin_grant_supervisor_permission(uuid, text, text, uuid) from public;
grant execute on function public.admin_grant_supervisor_permission(uuid, text, text, uuid) to authenticated;
