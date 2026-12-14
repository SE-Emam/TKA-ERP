-- Migration 20261115000000_rpc_schema_drift_fixes.sql
-- Fixes schema drift between the SECURITY DEFINER workflow RPCs and the hardened
-- data model (20261101000000 + 20261102000000).
--
-- Root cause: four RPCs were written against an earlier draft schema and never
-- re-validated against the final tables. Live testing on the local stack showed
-- every call failing with a 42702/42703/23502 error:
--   create_course                 -> column "mode" is of type course_mode but expression is of type text
--   record_assessment             -> null value in column "student_id" of relation "assessments"
--   record_attendance             -> record "v_existing" has no field "excuse_reason"
--   approve_and_enroll_admission  -> null value in column "course_id" of relation "group_memberships"
--
-- This migration is additive and forward-only: no data is deleted, no column is
-- dropped, and every function keeps its existing signature so PostgREST callers
-- (and the deployed RPC names) stay stable.

-- ---------------------------------------------------------------------------
-- 0. attendance_records.excuse_reason
-- The RPC and TrainerAttendanceManager both read/write a free-text excuse
-- reason. The hardened table only kept the boolean `excused_before_lesson`, so
-- the column is restored as nullable text (no backfill, no default).
-- `excused_before_lesson` keeps its own meaning and is not overwritten here.
-- ---------------------------------------------------------------------------
alter table public.attendance_records
  add column if not exists excuse_reason text;

comment on column public.attendance_records.excuse_reason is
  'Free-text reason captured when a trainer records an excused absence.';

-- ---------------------------------------------------------------------------
-- 1. create_course
-- `p_mode` is text on the wire (PostgREST) but the column is the course_mode
-- enum. Validate the value and cast explicitly; the previous default 'cohort'
-- does not exist in the enum (approval_required | free).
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
  if not public.is_admin() then
    raise exception 'not authorized: admin only';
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
-- 2. record_attendance
-- `excuse_reason` now exists (section 0), so both the update and insert
-- branches can store it. No other behaviour changes: the 3-excuse cap, the
-- advisory lock, and the approved-record freeze stay exactly as they were.
-- ---------------------------------------------------------------------------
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
       where ta.trainer_id = v_actor and ta.group_id = v_group_id and ta.ended_at is null))) then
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

    -- Only the mutable fields change: the trigger in 20261102000000 freezes
    -- the record identity (submitted_by / submitted_at / lesson / student).
    update public.attendance_records
      set status = p_status::public.attendance_status,
          excuse_reason = case when p_status = 'excused' then coalesce(p_excuse_reason, v_existing.excuse_reason) else null end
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
      p_lesson_id, v_group_id, v_membership_id, p_student_id, p_status::public.attendance_status,
      case when p_status = 'excused' then p_excuse_reason else null end, v_actor, now()
    ) returning id into v_record_id;
  end if;

  return v_record_id;
end $$;

revoke all on function public.record_attendance(uuid, uuid, text, text) from public;
grant execute on function public.record_attendance(uuid, uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. record_assessment
-- assessments requires the full ownership chain (student, course, group,
-- membership, trainer assignment) as NOT NULL, and the composite foreign keys
-- must agree with enrollments / group_memberships / trainer_assignments.
-- Derive every one of them from the enrollment instead of trusting the caller.
-- Authorization is also tightened: a trainer may only grade a student in a
-- group they are assigned to (previously any trainer could grade any
-- enrollment).
-- ---------------------------------------------------------------------------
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
  v_group_id uuid;
  v_membership_id uuid;
  v_assignment_id uuid;
  v_trainer_id uuid;
  v_assessment_id uuid;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if not (public.is_admin() or public.is_trainer()) then
    raise exception 'not authorized';
  end if;
  if p_score is null or p_score < 0 or p_score > 100 then
    raise exception 'invalid score: must be between 0 and 100';
  end if;

  select * into v_enrollment from public.enrollments where id = p_enrollment_id;
  if not found then raise exception 'enrollment not found'; end if;

  -- The assessment is attached to the student's single active group membership.
  select gm.id, gm.group_id into v_membership_id, v_group_id
    from public.group_memberships gm
    where gm.enrollment_id = p_enrollment_id and gm.ended_at is null
    order by gm.started_at desc
    limit 1;

  if v_membership_id is null then
    raise exception 'student_not_in_group: الطالب غير مسكَّن في مجموعة نشطة';
  end if;

  -- A trainer must own the assignment for that group; an admin may grade on
  -- behalf of the assigned trainer (the column is NOT NULL and part of the
  -- composite FK, so it must be the real assignment).
  select ta.id, ta.trainer_id into v_assignment_id, v_trainer_id
    from public.trainer_assignments ta
    where ta.group_id = v_group_id
      and ta.ended_at is null
      and (ta.trainer_id = v_actor or public.is_admin())
    order by (ta.trainer_id = v_actor) desc
    limit 1;

  if v_assignment_id is null then
    if public.is_trainer() then
      raise exception 'not authorized: المدرب غير مُسند لهذه المجموعة';
    end if;
    raise exception 'no_trainer_assigned: لا يوجد مدرب مُسند للمجموعة';
  end if;

  insert into public.assessments (
    enrollment_id, trainer_id, score, component_scores, is_final,
    approved_at, approved_by, components_version, notes_private,
    student_id, course_id, group_id, membership_id, trainer_assignment_id
  ) values (
    p_enrollment_id,
    v_trainer_id,
    p_score,
    coalesce(p_component_scores, '{}'::jsonb),
    p_is_final,
    case when p_approve then now() else null end,
    case when p_approve then v_actor else null end,
    'v1',
    p_notes,
    v_enrollment.student_id,
    v_enrollment.course_id,
    v_group_id,
    v_membership_id,
    v_assignment_id
  ) returning id into v_assessment_id;

  return v_assessment_id;
end $$;

revoke all on function public.record_assessment(uuid, numeric, jsonb, boolean, boolean, text) from public;
grant execute on function public.record_assessment(uuid, numeric, jsonb, boolean, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. approve_and_enroll_admission
-- group_memberships requires course_id and student_id (NOT NULL, and both are
-- part of composite FKs to groups/enrollments). Both are derived from the
-- group and the admission. Two extra guards replace raw constraint errors:
--   * an admission without a linked account cannot be enrolled;
--   * an enrollment already active in another group is reported clearly.
-- ---------------------------------------------------------------------------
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
  v_active_membership uuid;
  v_active_group uuid;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if not (public.is_admin() or public.has_grant(v_actor, 'admissions.review', 'admissions', null)) then
    raise exception 'not authorized';
  end if;

  select * into v_adm from public.admissions where id = p_admission_id for update;
  if not found then raise exception 'admission not found'; end if;
  if v_adm.status <> 'pending' then raise exception 'admission not pending'; end if;
  if v_adm.applicant_user_id is null then
    raise exception 'admission_without_account: طلب القبول غير مرتبط بحساب مستخدم ولا يمكن تسكينه';
  end if;

  select * into v_grp from public.groups where id = p_group_id;
  if not found then raise exception 'group not found'; end if;

  if v_adm.course_id is not null and v_grp.course_id <> v_adm.course_id then
    raise exception 'course_mismatch: المجموعة لا تنتمي إلى كورس طلب القبول';
  end if;

  update public.admissions
    set status = 'approved',
        course_id = coalesce(course_id, v_grp.course_id),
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

  -- One active membership per enrollment (unique partial index). Report the
  -- conflict instead of surfacing a raw 23505.
  select gm.id, gm.group_id into v_active_membership, v_active_group
    from public.group_memberships gm
    where gm.enrollment_id = v_enrollment_id and gm.ended_at is null
    limit 1;

  if v_active_membership is not null and v_active_group <> p_group_id then
    raise exception 'student_already_in_group: الطالب مسكَّن بالفعل في مجموعة أخرى';
  end if;

  if v_active_membership is null then
    insert into public.group_memberships (
      group_id, enrollment_id, course_id, student_id, started_at, assigned_by
    ) values (
      p_group_id, v_enrollment_id, v_grp.course_id, v_adm.applicant_user_id, now(), v_actor
    );
  end if;

  return v_enrollment_id;
end $$;

revoke all on function public.approve_and_enroll_admission(uuid, uuid) from public;
grant execute on function public.approve_and_enroll_admission(uuid, uuid) to authenticated;
