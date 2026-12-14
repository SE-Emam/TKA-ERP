-- Happy-path integration test for the workflow RPCs repaired by
-- 20261115000000_rpc_schema_drift_fixes.sql.
--
-- Every call runs through the real SECURITY DEFINER function with a simulated
-- signed-in identity (request.jwt.claim.sub), so it exercises the same
-- authorization and constraint chain PostgREST uses in production:
--   create_course -> create_group -> assign trainer -> approve + enroll ->
--   schedule lesson -> record attendance -> approve attendance ->
--   record assessment -> issue certificate.
-- The whole block rolls back; only synthetic rows are used.

begin;

do $$
declare
  v_admin uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
  v_trainer uuid := 'aaaaaaaa-0000-0000-0000-000000000003';
  v_student uuid := 'aaaaaaaa-0000-0000-0000-000000000004';
  v_course uuid;
  v_group uuid;
  v_course2 uuid;
  v_group2 uuid;
  v_enrollment2 uuid;
  v_admission uuid := 'eeeeeeee-0000-0000-0000-000000000001';
  v_orphan_admission uuid := 'eeeeeeee-0000-0000-0000-000000000002';
  v_enrollment uuid;
  v_lesson uuid;
  v_lesson2 uuid;
  v_attendance uuid;
  v_attendance2 uuid;
  v_assessment uuid;
  v_certificate uuid;
  v_text text;
  v_int integer;
begin
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', v_admin::text, true);

  -- 1. create_course: text -> course_mode cast and validation -----------------
  v_course := public.create_course('RPC Happy Path Course', 'rpc-happy-path-course', null, 'approval_required');

  if not exists (select 1 from public.courses where id = v_course and mode = 'approval_required' and published) then
    raise exception 'FAIL: create_course did not persist an approval_required course';
  end if;

  begin
    perform public.create_course('Bad Mode Course', 'rpc-bad-mode', null, 'cohort');
    raise exception 'FAIL: create_course accepted an out-of-enum mode';
  exception
    when others then
      if position('invalid_mode' in sqlerrm) = 0 then
        raise exception 'FAIL: create_course rejected the mode with the wrong error: %', sqlerrm;
      end if;
  end;

  -- 2. group + trainer assignment -------------------------------------------
  v_group := public.create_group(v_course, 'RPC-HP-G1', 'Level 1', 12, 60, 'open');

  if not exists (select 1 from public.groups where id = v_group and course_id = v_course) then
    raise exception 'FAIL: create_group did not persist the group';
  end if;

  perform public.assign_trainer_to_group(v_group, v_trainer, 'Computer Science');

  -- 3. admission without an account must be rejected, not crash on a NOT NULL
  insert into public.admissions (id, applicant_user_id, kind, course_id, status)
    values (v_orphan_admission, null, 'student_course', v_course, 'pending');

  begin
    perform public.approve_and_enroll_admission(v_orphan_admission, v_group);
    raise exception 'FAIL: approve_and_enroll_admission enrolled an admission without a user';
  exception
    when others then
      if position('admission_without_account' in sqlerrm) = 0 then
        raise exception 'FAIL: orphan admission rejected with the wrong error: %', sqlerrm;
      end if;
  end;

  -- 4. approve_and_enroll_admission: group_memberships needs course/student --
  insert into public.admissions (id, applicant_user_id, kind, course_id, status)
    values (v_admission, v_student, 'student_course', v_course, 'pending');

  v_enrollment := public.approve_and_enroll_admission(v_admission, v_group);

  if not exists (
    select 1 from public.group_memberships gm
    where gm.enrollment_id = v_enrollment
      and gm.group_id = v_group
      and gm.course_id = v_course
      and gm.student_id = v_student
      and gm.ended_at is null
  ) then
    raise exception 'FAIL: group_memberships row missing course_id/student_id';
  end if;

  if not exists (
    select 1 from public.enrollments
    where id = v_enrollment and student_id = v_student and course_id = v_course and status = 'active'
  ) then
    raise exception 'FAIL: enrollment not activated by approve_and_enroll_admission';
  end if;

  -- 5. lesson + attendance (trainer session) ---------------------------------
  v_lesson := public.schedule_group_lesson(v_group, now() + interval '1 day');

  perform set_config('request.jwt.claim.sub', v_trainer::text, true);

  v_attendance := public.record_attendance(v_lesson, v_student, 'excused', 'عذر طبي معتمد');

  if not exists (
    select 1 from public.attendance_records
    where id = v_attendance and status = 'excused' and excuse_reason = 'عذر طبي معتمد'
  ) then
    raise exception 'FAIL: record_attendance did not store status/excuse_reason';
  end if;

  -- A second write on an existing unapproved record must update it in place and
  -- must not touch the frozen identity columns (submitted_by / submitted_at).
  -- The draft is inserted directly with an older submitted_at so that any
  -- regression rewriting the timestamp trips the lifecycle trigger, exactly as
  -- it does across two separate PostgREST calls.
  v_lesson2 := public.schedule_group_lesson(v_group, now() + interval '2 days');

  insert into public.attendance_records (
    lesson_id, group_id, membership_id, student_id, status, excuse_reason, submitted_by, submitted_at
  ) values (
    v_lesson2, v_group,
    (select id from public.group_memberships where enrollment_id = v_enrollment and ended_at is null),
    v_student, 'excused', 'draft reason', v_trainer, now() - interval '2 hours'
  ) returning id into v_attendance2;

  v_attendance2 := public.record_attendance(v_lesson2, v_student, 'present', null);

  if (select count(*) from public.attendance_records where lesson_id = v_lesson2 and student_id = v_student) <> 1 then
    raise exception 'FAIL: record_attendance created a duplicate row';
  end if;

  if not exists (
    select 1 from public.attendance_records
    where id = v_attendance2
      and status = 'present'
      and excuse_reason is null
      and submitted_at < now() - interval '1 hour'
  ) then
    raise exception 'FAIL: update path rewrote status, excuse_reason or the frozen submitted_at';
  end if;

  v_int := public.approve_lesson_attendance(v_lesson);
  if v_int <> 1 then
    raise exception 'FAIL: approve_lesson_attendance approved % rows, expected 1', v_int;
  end if;

  -- 6. record_assessment derives the full ownership chain --------------------
  v_assessment := public.record_assessment(v_enrollment, 88.5, '{"exam":88.5}'::jsonb, true, true, 'RPC happy path');

  if not exists (
    select 1 from public.assessments
    where id = v_assessment
      and enrollment_id = v_enrollment
      and student_id = v_student
      and course_id = v_course
      and group_id = v_group
      and trainer_id = v_trainer
      and approved_at is not null
      and is_final
  ) then
    raise exception 'FAIL: assessment ownership columns were not derived correctly';
  end if;

  if not exists (
    select 1 from public.assessments a
    join public.group_memberships gm on gm.id = a.membership_id
    join public.trainer_assignments ta on ta.id = a.trainer_assignment_id
    where a.id = v_assessment and gm.student_id = v_student and ta.trainer_id = v_trainer
  ) then
    raise exception 'FAIL: assessment membership/assignment do not match the composite FKs';
  end if;

  -- 7. a trainer outside the group assignment cannot grade -------------------
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  v_course2 := public.create_course('RPC Unassigned Group Course', 'rpc-unassigned-course', null, 'free');
  v_group2 := public.create_group(v_course2, 'RPC-HP-G2', 'Level 1', 12, 60, 'open');

  insert into public.enrollments (student_id, course_id, status, started_at)
    values (v_student, v_course2, 'active', now())
    returning id into v_enrollment2;
  insert into public.group_memberships (group_id, enrollment_id, course_id, student_id, assigned_by)
    values (v_group2, v_enrollment2, v_course2, v_student, v_admin);

  perform set_config('request.jwt.claim.sub', v_trainer::text, true);
  begin
    perform public.record_assessment(v_enrollment2, 90, '{}'::jsonb, false, false, null);
    raise exception 'FAIL: an unassigned trainer was allowed to record an assessment';
  exception
    when others then
      if position('not authorized' in sqlerrm) = 0 then
        raise exception 'FAIL: unassigned trainer rejected with the wrong error: %', sqlerrm;
      end if;
  end;

  -- 8. certificate issuance on the repaired assessment chain ----------------
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  v_certificate := public.issue_certificate(v_assessment, v_admin, 'TKA-RPC-HP-0001');

  if not exists (
    select 1 from public.certificates
    where id = v_certificate
      and student_id = v_student
      and course_id = v_course
      and qualifying_assessment_id = v_assessment
  ) then
    raise exception 'FAIL: certificate was not linked to the assessment chain';
  end if;

  -- 9. fixed Teams group link: the link belongs to the group, not the lesson.
  perform set_config('request.jwt.claim.sub', v_trainer::text, true);
  perform public.set_group_meeting_link(v_group, 'teams', 'https://teams.microsoft.com/l/meetup-join/live-rpc');

  if not exists (
    select 1 from public.groups
    where id = v_group and meeting_provider = 'teams'
      and meeting_url = 'https://teams.microsoft.com/l/meetup-join/live-rpc'
      and meeting_updated_by = v_trainer
  ) then
    raise exception 'FAIL: group Teams link was not persisted';
  end if;

  if not exists (
    select 1 from public.get_group_meeting_link(v_group)
    where provider = 'teams' and meeting_url = 'https://teams.microsoft.com/l/meetup-join/live-rpc'
  ) then
    raise exception 'FAIL: authorized group Teams link was not returned';
  end if;

  begin
    perform public.set_group_meeting_link(v_group, 'Microsoft Teams', 'https://teams.microsoft.com/legacy');
    raise exception 'FAIL: non-Teams provider was accepted';
  exception
    when others then
      if position('invalid_meeting_provider' in sqlerrm) = 0 then
        raise exception 'FAIL: invalid provider rejected with wrong error: %', sqlerrm;
      end if;
  end;

  begin
    perform public.set_group_meeting_link(v_group, 'teams', 'http://teams.microsoft.com/insecure');
    raise exception 'FAIL: insecure Teams URL was accepted';
  exception
    when others then
      if position('invalid_meeting_url' in sqlerrm) = 0 then
        raise exception 'FAIL: invalid URL rejected with wrong error: %', sqlerrm;
      end if;
  end;

  perform public.set_group_meeting_link(v_group, 'teams', null);
  perform set_config('request.jwt.claim.sub', v_trainer::text, true);
  if exists (select 1 from public.get_group_meeting_link(v_group)) then
    raise exception 'FAIL: link getter should return no rows when the group link is empty';
  end if;

  raise notice 'PASS: full RPC happy path (course -> group -> admission -> attendance -> assessment -> certificate) + Teams group link';
end;
$$;

rollback;
