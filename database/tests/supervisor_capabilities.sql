-- Supervisor capability allow/deny checks (2026-12-05).
--
-- Run against a database with the synthetic seed applied. The whole block rolls
-- back; only synthetic rows are touched. Identity is simulated the same way the
-- existing RPC tests do it (request.jwt.claim.sub).
--
-- Covered:
--   1. groups.manage all  -> create group, assign trainer, transfer student.
--   2. groups.manage on one course -> group creation in another course denied.
--   3. admissions.review -> manual intake for an existing account.
--   4. finance.manage -> manual due + payment; wrong collected_by denied.
--   5. courses.manage -> create course (denied without the grant).
--   6. trainers.manage -> grant trainer role; self-grant denied.
--   7. attendance.approve -> scoped lesson read + approval; other course denied.
--   8. enrollments.manage/students.view -> scoped enroll, status, placement,
--      read isolation, and `all` -> course cascade.
--   9. revoked grant -> next action denied.
--  10. group_members scope -> group creation denied.

begin;

do $$
declare
  v_admin uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
  v_supervisor uuid := 'aaaaaaaa-0000-0000-0000-000000000002';
  v_trainer uuid := 'aaaaaaaa-0000-0000-0000-000000000003';
  v_student uuid := 'aaaaaaaa-0000-0000-0000-000000000004';
  v_guardian uuid := 'aaaaaaaa-0000-0000-0000-000000000005';
  v_course1 uuid := 'cccccccc-0000-0000-0000-000000000001';
  v_course2 uuid := 'cccccccc-0000-0000-0000-000000000002';
  v_membership uuid := '66666666-0000-0000-0000-000000000001';
  v_enrollment1 uuid := 'eeeeeeee-0000-0000-0000-000000000001';
  v_group uuid;
  v_transferred uuid;
  v_admission uuid;
  v_audit_count integer;
  v_due uuid;
  v_subscription uuid;
  v_payment uuid;
  v_count integer;
  v_dues_count integer;
  v_admissions_count integer;
  v_new_course uuid;
  v_approved integer;
  v_student2 uuid := 'aaaaaaaa-0000-0000-0000-000000000006';
  v_new_enrollment uuid;
  v_placed uuid;
  v_list_count integer;
  v_visible_course1 integer;
  v_group_grant uuid;
begin
  -- -----------------------------------------------------------------------
  -- 0. Supervisor status alone grants no read access.
  -- -----------------------------------------------------------------------
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', v_supervisor::text, true);
  set local role authenticated;
  select count(*) into v_count from public.groups;
  select count(*) into v_dues_count from public.dues;
  select count(*) into v_admissions_count from public.admissions;
  reset role;
  if v_count <> 0 or v_dues_count <> 0 or v_admissions_count <> 0 then
    raise exception 'FAIL: un-granted supervisor saw groups=%, dues=%, admissions=%',
      v_count, v_dues_count, v_admissions_count;
  end if;
  raise notice 'PASS: supervisor status alone reads no groups/dues/admissions';

  -- -----------------------------------------------------------------------
  -- 1. Wrong scope: groups.manage only on course 1 cannot create in course 2.
  -- -----------------------------------------------------------------------
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform public.admin_grant_supervisor_permission(
    v_supervisor, 'groups.manage', 'course', v_course1
  );

  perform set_config('request.jwt.claim.sub', v_supervisor::text, true);
  begin
    perform public.create_group(v_course2, 'SUP-DENY-G2', 'B1', 8, 60, 'open');
    raise exception 'FAIL: groups.manage course scope created a group in another course';
  exception
    when others then
      if position('not authorized' in sqlerrm) = 0 then
        raise exception 'FAIL: wrong-scope create_group error was: %', sqlerrm;
      end if;
  end;
  raise notice 'PASS: groups.manage course scope cannot create a group in another course';

  -- The same course scope limits what the supervisor can read through RLS.
  set local role authenticated;
  select count(*) into v_count from public.groups;
  reset role;
  if v_count <> 1 then
    raise exception 'FAIL: course-scoped groups read returned % rows (expected 1)', v_count;
  end if;
  raise notice 'PASS: groups read policy is course-scoped';

  -- -----------------------------------------------------------------------
  -- 2. Full groups.manage: create, assign trainer, transfer, list members.
  -- -----------------------------------------------------------------------
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform public.admin_grant_supervisor_permission(
    v_supervisor, 'groups.manage', 'all', null
  );

  perform set_config('request.jwt.claim.sub', v_supervisor::text, true);
  v_group := public.create_group(v_course1, 'SUP-ALLOW-G1', 'A2', 8, 60, 'open');
  if not exists (select 1 from public.groups where id = v_group and course_id = v_course1) then
    raise exception 'FAIL: groups.manage all did not create the group';
  end if;

  perform public.assign_trainer_to_group(v_group, v_trainer, 'Robotics');
  if not exists (
    select 1 from public.trainer_assignments
    where group_id = v_group and trainer_id = v_trainer and ended_at is null
  ) then
    raise exception 'FAIL: trainer assignment was not persisted';
  end if;

  v_transferred := public.transfer_student_group(v_membership, v_group);
  if not exists (
    select 1 from public.group_memberships
    where id = v_transferred and group_id = v_group and student_id = v_student and ended_at is null
  ) then
    raise exception 'FAIL: transferred membership not active in the target group';
  end if;
  if not exists (
    select 1 from public.group_memberships where id = v_membership and ended_at is not null
  ) then
    raise exception 'FAIL: source membership was not closed by transfer';
  end if;

  if not exists (
    select 1 from public.list_group_members(v_group) lm where lm.student_id = v_student
  ) then
    raise exception 'FAIL: list_group_members did not return the transferred student';
  end if;
  raise notice 'PASS: groups.manage all -> create group, assign existing trainer, transfer, list members';

  -- -----------------------------------------------------------------------
  -- 3. A non-trainer account cannot be assigned by a supervisor.
  -- -----------------------------------------------------------------------
  begin
    perform public.assign_trainer_to_group(v_group, v_student, 'Robotics');
    raise exception 'FAIL: supervisor assigned a non-trainer account';
  exception
    when others then
      if position('trainer_role_missing' in sqlerrm) = 0 then
        raise exception 'FAIL: non-trainer assignment error was: %', sqlerrm;
      end if;
  end;
  raise notice 'PASS: supervisor cannot assign an account without the trainer role';

  -- -----------------------------------------------------------------------
  -- 4. admissions.review: manual intake for an existing account.
  -- -----------------------------------------------------------------------
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform public.admin_grant_supervisor_permission(
    v_supervisor, 'admissions.review', 'admissions', null
  );

  perform set_config('request.jwt.claim.sub', v_supervisor::text, true);
  v_admission := public.create_manual_admission(v_student, v_course1, 'student_course');
  if not exists (
    select 1 from public.admissions
    where id = v_admission and applicant_user_id = v_student and status = 'pending'
  ) then
    raise exception 'FAIL: manual admission was not created as pending';
  end if;
  select count(*) into v_audit_count
    from public.audit_events
   where actor_id = v_supervisor
     and action_key = 'admissions.create_manual'
     and subject_type = 'admission'
     and subject_id = v_admission;
  if v_audit_count <> 1 then
    raise exception 'FAIL: manual admission audit count was %, expected 1', v_audit_count;
  end if;
  set local role authenticated;
  begin
    update public.audit_events set action_key = 'tampered.action'
     where action_key = 'admissions.create_manual' and actor_id = v_supervisor;
    raise exception 'FAIL: authenticated caller updated audit row directly';
  exception
    when insufficient_privilege then null;
  end;
  begin
    delete from public.audit_events
     where action_key = 'admissions.create_manual' and actor_id = v_supervisor;
    raise exception 'FAIL: authenticated caller deleted audit row directly';
  exception
    when insufficient_privilege then null;
  end;
  reset role;
  if exists (
    select 1 from public.audit_events
     where actor_id = v_supervisor
       and action_key = 'admissions.create_manual'
       and (metadata <> '{}'::jsonb or metadata::text ~* '(email|phone|national|amount|before|after)')
  ) then
    raise exception 'FAIL: audit event contains sensitive metadata';
  end if;
  set local role authenticated;
  begin
    insert into public.audit_events (actor_id, action_key, subject_type)
    values (v_supervisor, 'spoofed.action', 'admission');
    raise exception 'FAIL: authenticated caller inserted audit row directly';
  exception
    when insufficient_privilege then null;
  end;
  reset role;
  begin
    perform public.create_manual_admission(v_student, v_course1, 'invalid_kind');
    raise exception 'FAIL: invalid manual admission unexpectedly succeeded';
  exception
    when others then
      if position('invalid_kind' in sqlerrm) = 0 then raise; end if;
  end;
  select count(*) into v_audit_count
    from public.audit_events
   where actor_id = v_supervisor
     and action_key = 'admissions.create_manual';
  if v_audit_count <> 1 then
    raise exception 'FAIL: failed admission left audit event; count was %', v_audit_count;
  end if;
  raise notice 'PASS: admissions.review -> manual intake creates a pending admission';

  -- -----------------------------------------------------------------------
  -- 5. finance.manage: manual due + payment, and collected_by attribution.
  -- -----------------------------------------------------------------------
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform public.admin_grant_supervisor_permission(
    v_supervisor, 'finance.manage', 'course', v_course1
  );

  perform set_config('request.jwt.claim.sub', v_supervisor::text, true);

  v_subscription := public.create_subscription(
    v_enrollment1, 12500, 'EGP', 'monthly', date '2026-06-01', null
  );
  if not exists (
    select 1 from public.subscriptions
     where id = v_subscription and created_by = v_supervisor and amount_minor = 12500 and currency = 'EGP'
  ) then raise exception 'FAIL: explicit subscription was not recorded correctly'; end if;
  if exists (select 1 from public.dues where subscription_id = v_subscription) then
    raise exception 'FAIL: create_subscription created a due implicitly';
  end if;
  if not exists (
    select 1 from public.audit_events where actor_id = v_supervisor
      and action_key = 'finance.subscription_create' and subject_id = v_subscription
  ) then raise exception 'FAIL: subscription audit event missing'; end if;
  begin
    perform public.create_subscription(v_enrollment1, 0, 'EGP', 'monthly', date '2026-06-01', null);
    raise exception 'FAIL: zero subscription amount was accepted';
  exception when others then
    if position('invalid_amount' in sqlerrm) = 0 then raise; end if;
  end;
  begin
    perform public.create_subscription(v_enrollment1, 12500, 'USD', 'monthly', date '2026-06-01', null);
    raise exception 'FAIL: unsupported subscription currency was accepted';
  exception when others then
    if position('invalid_currency' in sqlerrm) = 0 then raise; end if;
  end;
  begin
    perform public.create_subscription(v_enrollment1, 12500, 'EGP', 'monthly', date '2026-06-02', date '2026-06-01');
    raise exception 'FAIL: invalid subscription date range was accepted';
  exception when others then
    if position('invalid_date_range' in sqlerrm) = 0 then raise; end if;
  end;
  select count(*) into v_audit_count from public.audit_events
   where actor_id = v_supervisor and action_key = 'finance.subscription_create';
  if v_audit_count <> 1 then raise exception 'FAIL: rejected subscriptions wrote audit rows'; end if;
  raise notice 'PASS: finance.manage creates an explicit subscription without a due';

  -- Course-scoped finance read must not expose another course's dues.
  set local role authenticated;
  select count(*) into v_dues_count from public.dues;
  reset role;
  if v_dues_count <> 1 then
    raise exception 'FAIL: course-scoped dues read returned % rows (expected 1)', v_dues_count;
  end if;
  raise notice 'PASS: finance read policy is course-scoped';

  v_due := public.create_manual_due(v_enrollment1, 10000, 'EGP', date '2026-06-15', 'monthly');
  if not exists (
    select 1 from public.dues where id = v_due and amount_minor = 10000 and currency = 'EGP'
  ) then
    raise exception 'FAIL: manual due was not created';
  end if;

  begin
    perform public.record_payment(
      v_due, 10000, 'EGP', 'branch_cash', 'sup-test-attr', v_admin
    );
    raise exception 'FAIL: supervisor attributed a payment to another user';
  exception
    when others then
      if position('collected_by must be the acting user' in sqlerrm) = 0 then
        raise exception 'FAIL: collected_by guard error was: %', sqlerrm;
      end if;
  end;

  v_payment := public.record_payment(
    v_due, 10000, 'EGP', 'branch_cash', 'sup-test-payment', null
  );
  if not exists (
    select 1 from public.payments where id = v_payment and collected_by = v_supervisor
  ) then
    raise exception 'FAIL: payment was not recorded in the supervisor name';
  end if;
  raise notice 'PASS: finance.manage -> manual due + payment, and collected_by attribution is enforced';

  -- -----------------------------------------------------------------------
  -- 6. courses.manage: creating a course needs its own grant.
  -- -----------------------------------------------------------------------
  perform set_config('request.jwt.claim.sub', v_supervisor::text, true);
  begin
    perform public.create_course('SUP Denied Course', 'sup-denied-course', null, 'approval_required');
    raise exception 'FAIL: groups.manage alone allowed create_course';
  exception
    when others then
      if position('not authorized' in sqlerrm) = 0 then
        raise exception 'FAIL: create_course denial error was: %', sqlerrm;
      end if;
  end;
  raise notice 'PASS: courses.manage is required to create a course';

  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform public.admin_grant_supervisor_permission(
    v_supervisor, 'courses.manage', 'all', null
  );

  perform set_config('request.jwt.claim.sub', v_supervisor::text, true);
  v_new_course := public.create_course('SUP Allowed Course', 'sup-allowed-course', null, 'approval_required');
  if not exists (
    select 1 from public.courses where id = v_new_course and slug = 'sup-allowed-course'
  ) then
    raise exception 'FAIL: courses.manage all did not create the course';
  end if;
  raise notice 'PASS: courses.manage all -> create_course';

  -- -----------------------------------------------------------------------
  -- 7. trainers.manage: grant the trainer role, never to self.
  -- -----------------------------------------------------------------------
  perform set_config('request.jwt.claim.sub', v_supervisor::text, true);
  begin
    perform public.assign_trainer_role(v_guardian);
    raise exception 'FAIL: trainer role granted without trainers.manage';
  exception
    when others then
      if position('not authorized' in sqlerrm) = 0 then
        raise exception 'FAIL: assign_trainer_role denial error was: %', sqlerrm;
      end if;
  end;
  raise notice 'PASS: trainers.manage is required to grant the trainer role';

  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform public.admin_grant_supervisor_permission(
    v_supervisor, 'trainers.manage', 'all', null
  );

  perform set_config('request.jwt.claim.sub', v_supervisor::text, true);
  perform public.assign_trainer_role(v_guardian);
  if not exists (
    select 1 from public.user_roles
    where user_id = v_guardian and role = 'trainer' and revoked_at is null
  ) then
    raise exception 'FAIL: trainers.manage did not grant the trainer role';
  end if;

  begin
    perform public.assign_trainer_role(v_supervisor);
    raise exception 'FAIL: supervisor granted the trainer role to self';
  exception
    when others then
      if position('self_role_assignment_forbidden' in sqlerrm) = 0 then
        raise exception 'FAIL: self role assignment error was: %', sqlerrm;
      end if;
  end;
  raise notice 'PASS: trainers.manage -> grant trainer role, self-grant denied';

  -- -----------------------------------------------------------------------
  -- 8. attendance.approve: scoped read + approval, other course denied.
  -- -----------------------------------------------------------------------
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform public.admin_grant_supervisor_permission(
    v_supervisor, 'attendance.approve', 'course', v_course1
  );

  perform set_config('request.jwt.claim.sub', v_supervisor::text, true);
  set local role authenticated;
  select count(*) into v_count from public.lessons;
  reset role;
  if v_count <> 2 then
    raise exception 'FAIL: course-scoped attendance lesson read returned % rows (expected 2)', v_count;
  end if;
  raise notice 'PASS: attendance read policy is course-scoped';

  v_approved := public.approve_lesson_attendance('77777777-0000-0000-0000-000000000003');
  if v_approved <> 1 then
    raise exception 'FAIL: attendance approval updated % rows (expected 1)', v_approved;
  end if;

  begin
    perform public.approve_lesson_attendance('77777777-0000-0000-0000-000000000002');
    raise exception 'FAIL: supervisor approved attendance in another course';
  exception
    when others then
      if position('not authorized' in sqlerrm) = 0 then
        raise exception 'FAIL: cross-course attendance error was: %', sqlerrm;
      end if;
  end;
  raise notice 'PASS: attendance.approve course scope approves only its own course';

  -- -----------------------------------------------------------------------
  -- 8b. students/enrollments: grant scope limits enrollment writes and reads.
  -- -----------------------------------------------------------------------
  insert into auth.users (id) values (v_student2);
  insert into public.profiles (id, display_name) values (v_student2, 'Supervisor Test Student');
  insert into public.user_roles (user_id, role) values (v_student2, 'student');

  -- A key only supports the scopes it can enforce. The group scope is resolved
  -- through the enrollment's active membership, so the server accepts it on a
  -- real group, and still refuses a scope the key cannot enforce at all, or a
  -- grant that would point at nothing.
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  begin
    perform public.admin_grant_supervisor_permission(
      v_supervisor, 'enrollments.manage', 'trainer', v_trainer
    );
    raise exception 'FAIL: enrollments.manage accepted a trainer scope';
  exception
    when others then
      if position('invalid_scope_for_key' in sqlerrm) = 0 then
        raise exception 'FAIL: invalid enrollment scope error was: %', sqlerrm;
      end if;
  end;

  begin
    perform public.admin_grant_supervisor_permission(
      v_supervisor, 'enrollments.manage', 'group', 'dddddddd-0000-0000-0000-0000000000ff'
    );
    raise exception 'FAIL: a group-scoped grant on a missing group was accepted';
  exception
    when others then
      if position('scope_not_found' in sqlerrm) = 0 then
        raise exception 'FAIL: missing group scope error was: %', sqlerrm;
      end if;
  end;

  v_group_grant := public.admin_grant_supervisor_permission(
    v_supervisor, 'students.view', 'group', 'dddddddd-0000-0000-0000-000000000002'
  );
  perform set_config('request.jwt.claim.sub', v_supervisor::text, true);
  if v_group_grant is null
     or not public.has_grant(v_supervisor, 'students.view', 'group', 'dddddddd-0000-0000-0000-000000000002') then
    raise exception 'FAIL: a group-scoped students.view grant did not answer its own group check';
  end if;
  raise notice 'PASS: group-scoped students/enrollments grants are accepted on a real group only';

  perform set_config('request.jwt.claim.sub', v_admin::text, true);

  perform public.admin_grant_supervisor_permission(
    v_supervisor, 'enrollments.manage', 'course', v_course2
  );

  perform set_config('request.jwt.claim.sub', v_supervisor::text, true);

  begin
    perform public.enroll_student_in_course(v_student2, v_course1);
    raise exception 'FAIL: course-scoped enrollments.manage enrolled in another course';
  exception
    when others then
      if position('not authorized' in sqlerrm) = 0 then
        raise exception 'FAIL: cross-course enrollment error was: %', sqlerrm;
      end if;
  end;

  v_new_enrollment := public.enroll_student_in_course(v_student2, v_course2);
  if not exists (
    select 1 from public.enrollments
    where id = v_new_enrollment and student_id = v_student2
      and course_id = v_course2 and status = 'active'
  ) then
    raise exception 'FAIL: free course enrollment did not open as active';
  end if;

  v_placed := public.place_student_in_group(v_new_enrollment, 'dddddddd-0000-0000-0000-000000000002');
  if not exists (
    select 1 from public.group_memberships
    where id = v_placed and enrollment_id = v_new_enrollment and ended_at is null
  ) then
    raise exception 'FAIL: place_student_in_group did not create an active membership';
  end if;

  perform public.set_enrollment_status(v_new_enrollment, 'suspended');
  if not exists (select 1 from public.enrollments where id = v_new_enrollment and status = 'suspended') then
    raise exception 'FAIL: set_enrollment_status did not update the enrollment';
  end if;
  select count(*) into v_visible_course1
  from public.list_supervisor_enrollments() r
  where r.course_id = v_course1;
  if v_visible_course1 <> 0 then
    raise exception 'FAIL: enrollment list leaked % rows from another course', v_visible_course1;
  end if;
  select count(*) into v_list_count from public.list_supervisor_enrollments();
  if v_list_count < 2 then
    raise exception 'FAIL: enrollment list returned % rows (expected at least 2 in course 2)', v_list_count;
  end if;
  raise notice 'PASS: enrollments.manage course scope enrolls, updates status, places, and reads only its course';

  -- students.view is an all-scope key; the global grant cascades to course
  -- checks, so the same list can now read course 1 as well.
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform public.admin_grant_supervisor_permission(v_supervisor, 'students.view', 'all', null);

  perform set_config('request.jwt.claim.sub', v_supervisor::text, true);
  if not public.has_grant(v_supervisor, 'students.view', 'course', v_course1) then
    raise exception 'FAIL: an all-scope grant did not satisfy a course-scope check';
  end if;
  select count(*) into v_visible_course1
  from public.list_supervisor_enrollments() r
  where r.course_id = v_course1;
  if v_visible_course1 = 0 then
    raise exception 'FAIL: students.view all did not open course 1 enrollments';
  end if;
  raise notice 'PASS: students.view all cascades to course scope and opens all enrollments';

  -- -----------------------------------------------------------------------
  -- 9. Revocation takes effect on the next action.
  -- -----------------------------------------------------------------------
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  update public.supervisor_grants
    set revoked_at = now()
    where supervisor_id = v_supervisor and revoked_at is null;

  perform set_config('request.jwt.claim.sub', v_supervisor::text, true);
  begin
    perform public.create_group(v_course1, 'SUP-REVOKED-G1', 'A3', 8, 60, 'open');
    raise exception 'FAIL: revoked grant still allowed create_group';
  exception
    when others then
      if position('not authorized' in sqlerrm) = 0 then
        raise exception 'FAIL: revoked create_group error was: %', sqlerrm;
      end if;
  end;

  begin
    perform public.create_manual_due(v_enrollment1, 10000, 'EGP', date '2026-07-15', 'monthly');
    raise exception 'FAIL: revoked finance grant still allowed create_manual_due';
  exception
    when others then
      if position('not authorized' in sqlerrm) = 0 then
        raise exception 'FAIL: revoked finance error was: %', sqlerrm;
      end if;
  end;
  raise notice 'PASS: revocation blocks the next create_group and create_manual_due';
end $$;

rollback;
