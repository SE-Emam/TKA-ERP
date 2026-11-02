-- Migration 20261110000000_mutative_workflow_rpcs.sql
-- Mutative Workflow RPCs (SECURITY DEFINER)
-- Strict server-side enforcement for Admissions, Attendance, Assessments, Dues & Payments.

-- 1. approve_and_enroll_admission
create or replace function public.approve_and_enroll_admission(
  p_admission_id uuid,
  p_group_id uuid
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_adm record;
  v_grp record;
  v_enrollment_id uuid;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if not (public.is_admin() or public.has_grant(v_actor, 'admissions.review', 'admissions', null)) then
    raise exception 'not authorized';
  end if;

  select * into v_adm from public.admissions where id = p_admission_id for update;
  if not found then raise exception 'admission not found'; end if;
  if v_adm.status <> 'pending' then raise exception 'admission not pending'; end if;

  select * into v_grp from public.groups where id = p_group_id;
  if not found then raise exception 'group not found'; end if;

  if v_adm.course_id is not null and v_grp.course_id <> v_adm.course_id then
    raise exception 'course_mismatch: المجموعة لا تنتمي إلى كورس طلب القبول';
  end if;

  update public.admissions
    set status = 'approved',
        reviewed_by = v_actor,
        reviewed_at = now()
    where id = p_admission_id;

  select id into v_enrollment_id
    from public.enrollments
    where student_id = v_adm.applicant_user_id and course_id = v_grp.course_id
    limit 1;

  if v_enrollment_id is null then
    insert into public.enrollments (student_id, course_id, admission_id, status, started_at)
      values (v_adm.applicant_user_id, v_grp.course_id, p_admission_id, 'active', now())
      returning id into v_enrollment_id;
  else
    update public.enrollments
      set status = 'active', admission_id = coalesce(admission_id, p_admission_id), started_at = coalesce(started_at, now())
      where id = v_enrollment_id;
  end if;

  if not exists (select 1 from public.group_memberships where enrollment_id = v_enrollment_id and group_id = p_group_id and ended_at is null) then
    insert into public.group_memberships (group_id, enrollment_id, started_at, assigned_by)
      values (p_group_id, v_enrollment_id, now(), v_actor);
  end if;

  return v_enrollment_id;
end $$;

revoke all on function public.approve_and_enroll_admission(uuid, uuid) from public;
grant execute on function public.approve_and_enroll_admission(uuid, uuid) to authenticated;

-- 2. request_admission_correction
create or replace function public.request_admission_correction(
  p_admission_id uuid,
  p_notes text
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if not (public.is_admin() or public.has_grant(v_actor, 'admissions.review', 'admissions', null)) then
    raise exception 'not authorized';
  end if;
  update public.admissions
    set correction_token_hash = md5(coalesce(p_notes, 'correction_requested') || now()::text),
        correction_expires_at = now() + interval '7 days',
        updated_at = now()
    where id = p_admission_id and status = 'pending';
  if not found then raise exception 'admission not pending or not found'; end if;
end $$;

revoke all on function public.request_admission_correction(uuid, text) from public;
grant execute on function public.request_admission_correction(uuid, text) to authenticated;

-- 3. record_attendance
create or replace function public.record_attendance(
  p_lesson_id uuid,
  p_student_id uuid,
  p_status text,
  p_excuse_reason text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_lesson record;
  v_group_id uuid;
  v_membership_id uuid;
  v_record_id uuid;
  v_existing record;
  v_excused_count integer;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if p_status not in ('present','absent','excused') then
    raise exception 'invalid status: %', p_status;
  end if;

  select * into v_lesson from public.lessons where id = p_lesson_id;
  if not found then raise exception 'lesson not found'; end if;
  v_group_id := v_lesson.group_id;

  if not (public.is_admin() or (public.is_trainer() and exists (
       select 1 from public.trainer_assignments ta
       where ta.trainer_id = v_actor and ta.group_id = v_group_id))) then
    raise exception 'not authorized';
  end if;

  select gm.id into v_membership_id
    from public.group_memberships gm
    join public.enrollments e on e.id = gm.enrollment_id
    where gm.group_id = v_group_id and e.student_id = p_student_id and gm.ended_at is null
    limit 1;
  if v_membership_id is null then
    raise exception 'student not active in group';
  end if;

  select * into v_existing
    from public.attendance_records
    where lesson_id = p_lesson_id and student_id = p_student_id;

  if p_status = 'excused' then
    -- Defiant-9B Audit finding mitigation:
    -- Serialize excuse count validation per (group_id, student_id) via transaction advisory lock
    -- to completely prevent TOCTOU concurrent excuse threshold bypass.
    perform pg_advisory_xact_lock(hashtext('attendance_excuse:' || v_group_id::text || ':' || p_student_id::text));
  end if;

  if v_existing.id is not null then
    if v_existing.approved_at is not null then
      raise exception 'attendance_frozen: سجل الحضور معتمد ومقفل ولا يمكن تعديله';
    end if;

    if p_status = 'excused' and v_existing.status <> 'excused' then
      select count(*) into v_excused_count
        from public.attendance_records
        where group_id = v_group_id and student_id = p_student_id and status = 'excused' and id <> v_existing.id;
      if v_excused_count >= 3 then
        raise exception 'max_excuses_exceeded: لا يمكن قبول أكثر من 3 أعذار لهذا الطالب في هذه المجموعة';
      end if;
    end if;

    update public.attendance_records
      set status = p_status,
          excuse_reason = case when p_status = 'excused' then coalesce(p_excuse_reason, v_existing.excuse_reason) else null end,
          submitted_at = now(),
          submitted_by = v_actor
      where id = v_existing.id
      returning id into v_record_id;
  else
    if p_status = 'excused' then
      select count(*) into v_excused_count
        from public.attendance_records
        where group_id = v_group_id and student_id = p_student_id and status = 'excused';
      if v_excused_count >= 3 then
        raise exception 'max_excuses_exceeded: لا يمكن قبول أكثر من 3 أعذار لهذا الطالب في هذه المجموعة';
      end if;
    end if;

    insert into public.attendance_records (
      lesson_id, group_id, membership_id, student_id, status, excuse_reason, submitted_by, submitted_at
    ) values (
      p_lesson_id, v_group_id, v_membership_id, p_student_id, p_status,
      case when p_status = 'excused' then p_excuse_reason else null end, v_actor, now()
    ) returning id into v_record_id;
  end if;

  return v_record_id;
end $$;

revoke all on function public.record_attendance(uuid, uuid, text, text) from public;
grant execute on function public.record_attendance(uuid, uuid, text, text) to authenticated;

-- 4. approve_lesson_attendance
create or replace function public.approve_lesson_attendance(p_lesson_id uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_lesson record;
  v_count integer;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  select * into v_lesson from public.lessons where id = p_lesson_id;
  if not found then raise exception 'lesson not found'; end if;
  if not (public.is_admin() or (public.is_trainer() and exists (
       select 1 from public.trainer_assignments ta where ta.trainer_id = v_actor and ta.group_id = v_lesson.group_id))) then
    raise exception 'not authorized';
  end if;
  update public.attendance_records
    set approved_at = now(), approved_by = v_actor
    where lesson_id = p_lesson_id and approved_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

revoke all on function public.approve_lesson_attendance(uuid) from public;
grant execute on function public.approve_lesson_attendance(uuid) to authenticated;

-- 5. record_assessment & approve_assessment
create or replace function public.record_assessment(
  p_enrollment_id uuid,
  p_score numeric,
  p_component_scores jsonb default '{}'::jsonb,
  p_is_final boolean default false,
  p_approve boolean default false,
  p_notes text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_enrollment record;
  v_assessment_id uuid;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if not (public.is_admin() or public.is_trainer()) then
    raise exception 'not authorized';
  end if;
  if p_score < 0 or p_score > 100 then
    raise exception 'invalid score: must be between 0 and 100';
  end if;

  select * into v_enrollment from public.enrollments where id = p_enrollment_id;
  if not found then raise exception 'enrollment not found'; end if;

  insert into public.assessments (
    enrollment_id, trainer_id, score, component_scores, is_final,
    approved_at, approved_by, components_version, notes_private
  ) values (
    p_enrollment_id,
    v_actor,
    p_score,
    coalesce(p_component_scores, '{}'::jsonb),
    p_is_final,
    case when p_approve then now() else null end,
    case when p_approve then v_actor else null end,
    'v1',
    p_notes
  ) returning id into v_assessment_id;

  return v_assessment_id;
end $$;

revoke all on function public.record_assessment(uuid, numeric, jsonb, boolean, boolean, text) from public;
grant execute on function public.record_assessment(uuid, numeric, jsonb, boolean, boolean, text) to authenticated;

create or replace function public.approve_assessment(p_assessment_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if not (public.is_admin() or public.is_trainer()) then
    raise exception 'not authorized';
  end if;
  update public.assessments
    set approved_at = now(), approved_by = v_actor
    where id = p_assessment_id and approved_at is null;
  if not found then raise exception 'assessment not found or already approved'; end if;
end $$;

revoke all on function public.approve_assessment(uuid) from public;
grant execute on function public.approve_assessment(uuid) to authenticated;

-- 6. create_manual_due
create or replace function public.create_manual_due(
  p_enrollment_id uuid,
  p_amount_minor bigint,
  p_currency text,
  p_due_on date,
  p_subscription_period text default 'monthly'
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_sub_id uuid;
  v_due_id uuid;
  v_period public.subscription_period;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if not (public.is_admin() or public.has_grant(v_actor, 'finance.dues', 'finance', null)) then
    raise exception 'not authorized';
  end if;

  if p_currency not in ('EGP','SAR','AED') then
    raise exception 'invalid currency: only EGP, SAR, AED allowed' using errcode = '22000';
  end if;

  if p_amount_minor <= 0 then
    raise exception 'amount must be positive' using errcode = '22000';
  end if;

  if not exists (select 1 from public.enrollments where id = p_enrollment_id) then
    raise exception 'enrollment not found';
  end if;

  begin
    v_period := p_subscription_period::public.subscription_period;
  exception when others then
    v_period := 'monthly'::public.subscription_period;
  end;

  select id into v_sub_id
    from public.subscriptions
    where enrollment_id = p_enrollment_id and currency = p_currency
    order by starts_on desc
    limit 1;

  if v_sub_id is null then
    insert into public.subscriptions (enrollment_id, amount_minor, currency, period, starts_on, created_by)
      values (p_enrollment_id, p_amount_minor, p_currency, v_period, coalesce(p_due_on, current_date), v_actor)
      returning id into v_sub_id;
  end if;

  insert into public.dues (subscription_id, due_on, amount_minor, currency, created_by)
    values (v_sub_id, p_due_on, p_amount_minor, p_currency, v_actor)
    returning id into v_due_id;

  return v_due_id;
end $$;

revoke all on function public.create_manual_due(uuid, bigint, text, date, text) from public;
grant execute on function public.create_manual_due(uuid, bigint, text, date, text) to authenticated;

-- 7. record_payment (atomic, idempotent, enum-safe)
create or replace function public.record_payment(
  p_due_id uuid,
  p_amount_minor bigint,
  p_currency text,
  p_method text,
  p_idempotency_key text,
  p_collected_by uuid default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_due record;
  v_payment_id uuid;
  v_method public.payment_method;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if not (public.is_admin() or public.has_grant(v_actor, 'finance.payments', 'finance', null)) then
    raise exception 'not authorized';
  end if;

  select id into v_payment_id from public.payments where idempotency_key = p_idempotency_key;
  if v_payment_id is not null then return v_payment_id; end if;

  if p_method in ('branch_cash', 'cash') then
    v_method := 'branch_cash'::public.payment_method;
  elsif p_method in ('wallet', 'vodafone_cash') then
    v_method := 'wallet'::public.payment_method;
  elsif p_method = 'bank_transfer' then
    v_method := 'bank_transfer'::public.payment_method;
  elsif p_method = 'instapay' then
    v_method := 'instapay'::public.payment_method;
  else
    raise exception 'invalid payment method: %', p_method;
  end if;

  select d.*, s.currency as sub_currency, s.amount_minor as sub_amount
    into v_due
    from public.dues d
    join public.subscriptions s on s.id = d.subscription_id
    where d.id = p_due_id
    for update;
  if not found then raise exception 'due not found'; end if;

  if exists (select 1 from public.payments where due_id = p_due_id) then
    raise exception 'due already paid';
  end if;

  if p_amount_minor <> v_due.amount_minor then raise exception 'amount mismatch'; end if;
  if length(p_currency) <> 3 then raise exception 'invalid currency code'; end if;
  if p_currency <> v_due.currency then raise exception 'currency mismatch'; end if;

  insert into public.payments (due_id, amount_minor, currency, method, paid_at, collected_by, idempotency_key)
    values (p_due_id, p_amount_minor, p_currency, v_method, now(), coalesce(p_collected_by, v_actor), p_idempotency_key)
    returning id into v_payment_id;

  return v_payment_id;
end $$;

revoke all on function public.record_payment(uuid, bigint, text, text, text, uuid) from public;
grant execute on function public.record_payment(uuid, bigint, text, text, text, uuid) to authenticated;
