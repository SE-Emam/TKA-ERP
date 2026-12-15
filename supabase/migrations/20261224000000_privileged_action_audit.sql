-- ===========================================================================
-- A9 - privileged actions write an audit event
-- Security review 2026-12-14, finding A9.
-- ===========================================================================
-- `log_audit_event` already exists and is locked down: SECURITY DEFINER, no
-- client execute, empty metadata only, and audit_events is immutable by trigger.
-- Fifteen actions already call it from the supervisor operations migration, the
-- subscription function and the two role/payment functions redefined there.
--
-- This migration closes the remaining function-level gaps. The manager's
-- decision (15 December 2026) was function-level logging inside the same
-- transaction, not a table trigger, so that nothing that already logs is logged
-- twice. Each function below writes its row after its own write succeeds and
-- after every guard has passed, so a refused call writes nothing.
--
-- Keys reuse the existing dotted pattern:
--   admissions.approve          approve_admission, approve_and_enroll_admission
--   certificates.issue          issue_certificate (and therefore each certificate
--                               issued by issue_certificates_for_group, which
--                               calls it once per assessment)
--   supervisor.grant_revoke     admin_revoke_supervisor_permission
--
-- Not covered here, and deliberately:
--   trainers.role_assign / trainers.role_revoke - role changes are written by the
--   two trigger functions on user_roles, and the callable path assign_trainer_role
--   already logs trainers.role_grant. There is no function-level call site for a
--   revocation, so covering it needs either a callable admin function or a table
--   trigger, which the decision above rules out. Reported as an open point.
--   finance.payment_record - record_payment as defined in
--   20261216000000_supervisor_audit_events.sql already logs this key; the earlier
--   definition is superseded, so nothing to add.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. approve_admission
-- ---------------------------------------------------------------------------
create or replace function public.approve_admission(
  p_admission_id uuid,
  p_decision text,
  p_reason_code text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if p_decision not in ('approved','rejected') then raise exception 'invalid decision'; end if;
  if not (public.is_admin() or public.has_grant(v_actor, 'admissions.review', 'admissions', null)) then
    raise exception 'not authorized';
  end if;
  update public.admissions
    set status = p_decision::public.admission_status,
        reviewed_by = v_actor,
        reviewed_at = now(),
        rejection_reason_code = case when p_decision='rejected' then p_reason_code else null end
    where id = p_admission_id
      and status = 'pending';
  if not found then raise exception 'admission not pending or not found'; end if;
  perform public.log_audit_event('admissions.approve', 'admission', p_admission_id, '{}'::jsonb);
end $$;

revoke all on function public.approve_admission(uuid,text,text) from public;
grant execute on function public.approve_admission(uuid,text,text) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. approve_and_enroll_admission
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

  perform public.log_audit_event('admissions.approve', 'admission', p_admission_id, '{}'::jsonb);
  return v_enrollment_id;
end $$;

revoke all on function public.approve_and_enroll_admission(uuid, uuid) from public;
grant execute on function public.approve_and_enroll_admission(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. issue_certificate
-- ---------------------------------------------------------------------------
create or replace function public.issue_certificate(
  p_assessment_id uuid,
  p_issued_by uuid,
  p_certificate_number text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_issued_by uuid := coalesce(p_issued_by, auth.uid());
  v_number text := btrim(coalesce(p_certificate_number, ''));
  v_assessment record;
  v_existing uuid;
  v_cert_id uuid;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;

  if v_number = '' then
    raise exception 'certificate number is required (issued by Google Sheets)';
  end if;
  if length(v_number) > 64 then
    raise exception 'certificate number too long';
  end if;

  select a.id, a.student_id, a.course_id, a.enrollment_id, a.score, a.is_final, a.approved_at
    into v_assessment
    from public.assessments a
   where a.id = p_assessment_id;

  if not found then raise exception 'assessment not found'; end if;
  if v_assessment.approved_at is null then raise exception 'assessment not approved'; end if;
  if v_assessment.is_final is not true then raise exception 'assessment not final'; end if;
  if v_assessment.score < 75 then raise exception 'assessment score below 75'; end if;

  if not (
        public.is_admin()
        or public.has_grant(v_actor, 'certificates.issue', 'all', null)
        or public.has_grant(v_actor, 'certificates.issue', 'course', v_assessment.course_id)
      ) then
    raise exception 'not authorized';
  end if;

  select c.id into v_existing
    from public.certificates c
   where c.student_id = v_assessment.student_id
     and c.course_id = v_assessment.course_id;
  if v_existing is not null then
    raise exception 'certificate already issued for student/course';
  end if;

  insert into public.certificates (
    student_id, enrollment_id, qualifying_assessment_id, course_id,
    certificate_number, issued_at,
    qualifying_assessment_score, qualifying_assessment_is_final,
    idempotency_key, issued_by
  ) values (
    v_assessment.student_id, v_assessment.enrollment_id, v_assessment.id, v_assessment.course_id,
    v_number,
    now(),
    v_assessment.score, v_assessment.is_final,
    'issue:' || v_assessment.id::text, v_issued_by
  )
  returning id into v_cert_id;

  perform public.log_audit_event('certificates.issue', 'certificate', v_cert_id, '{}'::jsonb);
  return v_cert_id;
end;
$$;

revoke all on function public.issue_certificate(uuid, uuid, text) from public;
grant execute on function public.issue_certificate(uuid, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. admin_revoke_supervisor_permission
--    Logs only when a grant row actually changed, so a repeat revoke stays a
--    no-op and leaves no second audit row.
-- ---------------------------------------------------------------------------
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

  if found then
    perform public.log_audit_event('supervisor.grant_revoke', 'supervisor_grant', p_grant_id, '{}'::jsonb);
  end if;
end $$;

revoke all on function public.admin_revoke_supervisor_permission(uuid) from public;
grant execute on function public.admin_revoke_supervisor_permission(uuid) to authenticated;

commit;
