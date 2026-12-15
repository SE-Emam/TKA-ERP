-- ===========================================================================
-- A5 regression — a blocked account loses its access
-- Security review 2026-12-14, finding A5.
-- ===========================================================================
-- Synthetic fixture only; the whole file rolls back.
--
-- Checks both paths: reads through the Data API (restrictive policy on every
-- table) and privileged functions (role predicates require an active account).
-- Also pins the semantics: 'pending' and a missing row do not block.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Baseline with every seeded account active.
-- ---------------------------------------------------------------------------
set local role authenticated;

select set_config('request.jwt.claim.role', 'authenticated', true);

select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000004', true);
create temp table a5_active_student as
  select (select count(*)::int from public.profiles) as profiles,
         (select count(*)::int from public.enrollments) as enrollments;

select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000003', true);
create temp table a5_active_trainer as
  select (select count(*)::int from public.lessons) as lessons;

select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', true);
create temp table a5_active_admin as
  select (select count(*)::int from public.profiles) as profiles,
         public.is_admin() as is_admin;

reset role;

-- ---------------------------------------------------------------------------
-- 2. Block three accounts: student suspended, trainer disabled, admin closed.
-- ---------------------------------------------------------------------------
insert into public.account_states (user_id, status, changed_by, reason_code) values
  ('aaaaaaaa-0000-0000-0000-000000000004', 'suspended', 'aaaaaaaa-0000-0000-0000-000000000001', 'synthetic-test'),
  ('aaaaaaaa-0000-0000-0000-000000000003', 'disabled',  'aaaaaaaa-0000-0000-0000-000000000001', 'synthetic-test'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'closed',    'aaaaaaaa-0000-0000-0000-000000000001', 'synthetic-test');

set local role authenticated;

select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000004', true);
create temp table a5_suspended_student as
  select (select count(*)::int from public.profiles) as profiles,
         (select count(*)::int from public.enrollments) as enrollments;

select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000003', true);
create temp table a5_disabled_trainer as
  select (select count(*)::int from public.lessons) as lessons,
         public.is_trainer() as is_trainer;

select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', true);
create temp table a5_closed_admin as
  select (select count(*)::int from public.profiles) as profiles,
         public.is_admin() as is_admin;

reset role;

-- ---------------------------------------------------------------------------
-- 3. 'pending' does not block.
-- ---------------------------------------------------------------------------
insert into public.account_states (user_id, status, changed_by, reason_code)
values ('aaaaaaaa-0000-0000-0000-000000000005', 'pending', 'aaaaaaaa-0000-0000-0000-000000000001', 'synthetic-test');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000005', true);
create temp table a5_pending_guardian as
  select (select count(*)::int from public.enrollments) as enrollments;
reset role;

-- ---------------------------------------------------------------------------
-- 4. Assertions.
-- ---------------------------------------------------------------------------
do $$
declare
  v_active_student_profiles int;
  v_active_student_enrollments int;
  v_active_trainer_lessons int;
  v_active_admin_profiles int;
  v_active_admin_flag boolean;
  v_suspended_profiles int;
  v_suspended_enrollments int;
  v_disabled_lessons int;
  v_disabled_is_trainer boolean;
  v_closed_profiles int;
  v_closed_is_admin boolean;
  v_pending_enrollments int;
begin
  select profiles, enrollments into v_active_student_profiles, v_active_student_enrollments from a5_active_student;
  select lessons into v_active_trainer_lessons from a5_active_trainer;
  select profiles, is_admin into v_active_admin_profiles, v_active_admin_flag from a5_active_admin;
  select profiles, enrollments into v_suspended_profiles, v_suspended_enrollments from a5_suspended_student;
  select lessons, is_trainer into v_disabled_lessons, v_disabled_is_trainer from a5_disabled_trainer;
  select profiles, is_admin into v_closed_profiles, v_closed_is_admin from a5_closed_admin;
  select enrollments into v_pending_enrollments from a5_pending_guardian;

  -- 1. Active accounts are unchanged.
  if v_active_student_profiles <> 1 then
    raise exception 'A5 baseline: the active student expected their own profile row, got %', v_active_student_profiles;
  end if;
  if v_active_student_enrollments < 1 then
    raise exception 'A5 baseline: the active student expected enrollments, got %', v_active_student_enrollments;
  end if;
  if v_active_trainer_lessons < 1 then
    raise exception 'A5 baseline: the active trainer expected lessons, got %', v_active_trainer_lessons;
  end if;
  if v_active_admin_profiles < 2 or not v_active_admin_flag then
    raise exception 'A5 baseline: the active administrator expected to read profiles and pass is_admin()';
  end if;

  -- 2. Blocked accounts read nothing and fail the role predicates.
  if v_suspended_profiles <> 0 or v_suspended_enrollments <> 0 then
    raise exception 'A5: a suspended student still read % profile row(s) and % enrollment(s)',
      v_suspended_profiles, v_suspended_enrollments;
  end if;
  if v_disabled_lessons <> 0 then
    raise exception 'A5: a disabled trainer still read % lesson(s)', v_disabled_lessons;
  end if;
  if v_disabled_is_trainer then
    raise exception 'A5: is_trainer() still true for a disabled trainer';
  end if;
  if v_closed_profiles <> 0 then
    raise exception 'A5: a closed administrator still read % profile row(s)', v_closed_profiles;
  end if;
  if v_closed_is_admin then
    raise exception 'A5: is_admin() still true for a closed administrator';
  end if;

  -- 3. Nothing that works today changes.
  if v_pending_enrollments < 1 then
    raise exception 'A5: a pending account was blocked from its own records';
  end if;

  raise notice 'PASS: suspended, disabled and closed accounts lose read access and privileged calls';
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Privileged functions refuse a blocked caller.
-- ---------------------------------------------------------------------------
do $$
declare
  v_refused boolean;
  v_error text;
begin
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  -- Suspended trainer cannot record an assessment.
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000003', true);
  v_refused := false;
  begin
    perform public.record_assessment('eeeeeeee-0000-0000-0000-000000000001', 80, '{}'::jsonb, true, false, null);
  exception when others then
    v_refused := true;
    v_error := sqlerrm;
  end;
  if not v_refused then
    raise exception 'A5: a disabled trainer still recorded an assessment';
  end if;
  if position('not authorized' in v_error) = 0 then
    raise exception 'A5: expected a not-authorized refusal from record_assessment, got: %', v_error;
  end if;

  -- Closed administrator cannot assign a role.
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', true);
  v_refused := false;
  begin
    perform public.admin_assign_role('aaaaaaaa-0000-0000-0000-000000000005', 'student');
  exception when others then
    v_refused := true;
    v_error := sqlerrm;
  end;
  if not v_refused then
    raise exception 'A5: a closed administrator still assigned a role';
  end if;
  if position('not authorized' in v_error) = 0 then
    raise exception 'A5: expected a not-authorized refusal from admin_assign_role, got: %', v_error;
  end if;
end;
$$;


-- ---------------------------------------------------------------------------
-- 6. A blocked account cannot write through a permissive write policy either.
-- ---------------------------------------------------------------------------
do $$
declare
  v_rows int;
  v_refused boolean;
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000004', true);

  -- profiles_update_own_locale allows exactly this for an active account.
  update public.profiles set preferred_locale = 'ar'
   where id = 'aaaaaaaa-0000-0000-0000-000000000004';
  get diagnostics v_rows = row_count;
  if v_rows <> 0 then
    raise exception 'A5: a suspended student still updated % profile row(s)', v_rows;
  end if;

  -- admissions_insert_own allows exactly this for an active account.
  v_refused := false;
  begin
    insert into public.admissions (id, applicant_user_id, kind, course_id, status, submitted_by)
    values ('adadadad-0000-0000-0000-0000000000fe', 'aaaaaaaa-0000-0000-0000-000000000004',
            'student_course', 'cccccccc-0000-0000-0000-000000000001', 'pending',
            'aaaaaaaa-0000-0000-0000-000000000004');
  exception when others then
    v_refused := true;
  end;
  if not v_refused then
    raise exception 'A5: a suspended student still inserted an admission';
  end if;

  raise notice 'PASS: a blocked account cannot write through a permissive write policy';
end;
$$;

reset role;

rollback;
