-- ===========================================================================
-- ADMISSION APPROVAL: invite, bind, grant and enrol in one transaction
-- ===========================================================================
-- Approved registration plan rev 7 (2026-12-20), patch 1b. The form became
-- public, so an application can arrive with no account behind it. Until now
-- approval refused such an application outright ("admission_without_account"),
-- and even for one that had an account the student role was a separate admin
-- action, which is why a newly approved student could not open the student page.
--
-- Owner decision D6 (2026-12-20, 05:50): approval does all of it. The invite is
-- sent by the edge function (it needs the applicant's email, which only the
-- function can open from the sealed blob); this function then binds the
-- admission to that account, grants the student role and enrols the student in
-- the chosen group, in one transaction. If any step fails, none of it stands.
--
-- What this migration does NOT do: it opens no gate, grants no client a new
-- write path, and leaves the existing authorisation checks in place.
--
-- Idempotent: the function is replaced, and the helper is created only if it is
-- missing.
-- ===========================================================================

begin;

-- The invite path needs to know whether the email already has an account before
-- it invites one. auth.users is not reachable from a client role; this helper is
-- service_role only and returns an id, nothing else.
create or replace function public.user_id_by_email(p_email text)
returns uuid
language sql
stable
security definer
set search_path = public, auth
as $$
  select id from auth.users where lower(email) = lower(btrim(p_email)) limit 1;
$$;

revoke all on function public.user_id_by_email(text) from public;
revoke all on function public.user_id_by_email(text) from anon, authenticated;
grant execute on function public.user_id_by_email(text) to service_role;

-- The old two-argument signature is replaced, not overloaded: a second function
-- with the same name would keep the old behaviour reachable.
drop function if exists public.approve_and_enroll_admission(uuid, uuid);

create or replace function public.approve_and_enroll_admission(
  p_admission_id uuid,
  p_group_id uuid,
  p_student_user_id uuid default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_adm record;
  v_grp record;
  v_student uuid;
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

  -- A public application has no account yet: the invited one is passed in. An
  -- application that already has one keeps it, and a different account is a
  -- conflict rather than a silent rebinding.
  v_student := coalesce(v_adm.applicant_user_id, p_student_user_id);
  if v_student is null then
    raise exception 'admission_without_account: طلب القبول غير مرتبط بحساب مستخدم ولا يمكن تسكينه';
  end if;
  if v_adm.applicant_user_id is not null and p_student_user_id is not null
     and v_adm.applicant_user_id <> p_student_user_id then
    raise exception 'admission_account_conflict: طلب القبول مرتبط بحساب آخر';
  end if;

  select * into v_grp from public.groups where id = p_group_id;
  if not found then raise exception 'group not found'; end if;

  if v_adm.course_id is not null and v_grp.course_id <> v_adm.course_id then
    raise exception 'course_mismatch: المجموعة لا تنتمي إلى كورس طلب القبول';
  end if;

  -- One approval, one transaction: the admission is approved and bound to the
  -- account, the student role is granted, and the enrolment is created.
  update public.admissions
    set status = 'approved',
        applicant_user_id = v_student,
        submitted_by = coalesce(submitted_by, v_student),
        course_id = coalesce(course_id, v_grp.course_id),
        reviewed_by = v_actor,
        reviewed_at = now()
    where id = p_admission_id;

  if not exists (
    select 1 from public.user_roles
    where user_id = v_student and role = 'student' and revoked_at is null
  ) then
    insert into public.user_roles (user_id, role, granted_by)
      values (v_student, 'student', v_actor);
  end if;

  select id into v_enrollment_id
    from public.enrollments
    where student_id = v_student and course_id = v_grp.course_id
    limit 1;

  if v_enrollment_id is null then
    insert into public.enrollments (student_id, course_id, admission_id, status, started_at)
      values (v_student, v_grp.course_id, p_admission_id, 'active', now())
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
      p_group_id, v_enrollment_id, v_grp.course_id, v_student, now(), v_actor
    );
  end if;

  return v_enrollment_id;
end $$;

revoke all on function public.approve_and_enroll_admission(uuid, uuid, uuid) from public;
grant execute on function public.approve_and_enroll_admission(uuid, uuid, uuid) to authenticated;

commit;
