-- ===========================================================================
-- A2 regression — assessment approval must follow the trainer's assignment
-- Security review 2026-12-14, finding A2.
-- ===========================================================================
-- Synthetic fixture only; the whole file rolls back.
--
-- What it asserts:
--   1. a trainer with no active assignment for the assessment's group cannot
--      approve it, and the attempt leaves the record unapproved;
--   2. an assignment that has ended does not authorise approval either;
--   3. the trainer assigned to the group can approve, and an administrator can
--      approve on their behalf;
--   4. the assignment scoping that `record_assessment` already applies still
--      holds (regression guard, not a change made here);
--   5. an approved assessment cannot be approved a second time.
--
-- The fixture identifiers are the synthetic seed's: trainer …0003 is assigned
-- to groups …0001 and …0002, student …0004 is enrolled through …0001/…0002,
-- and administrator …0001 holds the admin role.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- Fixture: a second trainer with no active assignment, plus three unapproved
-- assessments (two in group …0001, one in group …0002).
-- ---------------------------------------------------------------------------
insert into auth.users (id) values ('aaaaaaaa-0000-0000-0000-0000000000a2');

insert into public.user_roles (user_id, role, granted_by)
values ('aaaaaaaa-0000-0000-0000-0000000000a2', 'trainer', 'aaaaaaaa-0000-0000-0000-000000000001');

-- An assignment for that trainer that has already ended.
insert into public.trainer_assignments
  (id, group_id, trainer_id, subject, assigned_by, started_at, ended_at)
values ('55555555-0000-0000-0000-0000000000a2', 'dddddddd-0000-0000-0000-000000000001',
        'aaaaaaaa-0000-0000-0000-0000000000a2', 'Ended Subject',
        'aaaaaaaa-0000-0000-0000-000000000001',
        now() - interval '10 days', now() - interval '1 day');

insert into public.assessments
  (id, enrollment_id, trainer_id, student_id, course_id, group_id, membership_id,
   trainer_assignment_id, score, component_scores, is_final, components_version,
   approved_at, approved_by)
values
  ('99999999-0000-0000-0000-0000000000a1', 'eeeeeeee-0000-0000-0000-000000000001',
   'aaaaaaaa-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000004',
   'cccccccc-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000001',
   '66666666-0000-0000-0000-000000000001', '55555555-0000-0000-0000-000000000001',
   80.00, '{}'::jsonb, true, 'demo-v1', null, null),
  ('99999999-0000-0000-0000-0000000000a2', 'eeeeeeee-0000-0000-0000-000000000002',
   'aaaaaaaa-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000004',
   'cccccccc-0000-0000-0000-000000000002', 'dddddddd-0000-0000-0000-000000000002',
   '66666666-0000-0000-0000-000000000002', '55555555-0000-0000-0000-000000000002',
   80.00, '{}'::jsonb, true, 'demo-v1', null, null),
  ('99999999-0000-0000-0000-0000000000a3', 'eeeeeeee-0000-0000-0000-000000000001',
   'aaaaaaaa-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000004',
   'cccccccc-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000001',
   '66666666-0000-0000-0000-000000000001', '55555555-0000-0000-0000-000000000001',
   90.00, '{}'::jsonb, true, 'demo-v1', null, null);

-- ---------------------------------------------------------------------------
-- Assertions.
-- ---------------------------------------------------------------------------
do $$
declare
  v_unassigned_trainer constant uuid := 'aaaaaaaa-0000-0000-0000-0000000000a2';
  v_assigned_trainer   constant uuid := 'aaaaaaaa-0000-0000-0000-000000000003';
  v_admin              constant uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
  v_group1_assessment  constant uuid := '99999999-0000-0000-0000-0000000000a1';
  v_group2_assessment  constant uuid := '99999999-0000-0000-0000-0000000000a2';
  v_ended_assessment   constant uuid := '99999999-0000-0000-0000-0000000000a3';
  v_refused boolean;
  v_error text;
  v_approved_by uuid;
  v_approved_at timestamptz;
begin
  -- 1. A trainer with no assignment for the group cannot approve.
  perform set_config('request.jwt.claim.sub', v_unassigned_trainer::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  v_refused := false;
  begin
    perform public.approve_assessment(v_group1_assessment);
  exception when others then
    v_refused := true;
    v_error := sqlerrm;
  end;
  if not v_refused then
    raise exception 'A2: a trainer with no assignment approved an assessment in group …0001';
  end if;
  if position('not authorized' in v_error) = 0 then
    raise exception 'A2: expected a not-authorized refusal, got: %', v_error;
  end if;

  -- The refused attempt must not have changed the record.
  select approved_at, approved_by into v_approved_at, v_approved_by
    from public.assessments where id = v_group1_assessment;
  if v_approved_at is not null or v_approved_by is not null then
    raise exception 'A2: a refused approval still modified the assessment';
  end if;

  -- 2. Same trainer, the other group: also refused.
  v_refused := false;
  begin
    perform public.approve_assessment(v_group2_assessment);
  exception when others then
    v_refused := true;
    v_error := sqlerrm;
  end;
  if not v_refused then
    raise exception 'A2: a trainer with no assignment approved an assessment in group …0002';
  end if;
  if position('not authorized' in v_error) = 0 then
    raise exception 'A2: expected a not-authorized refusal for group …0002, got: %', v_error;
  end if;

  -- 3. An ended assignment does not authorise approval either.
  v_refused := false;
  begin
    perform public.approve_assessment(v_ended_assessment);
  exception when others then
    v_refused := true;
    v_error := sqlerrm;
  end;
  if not v_refused then
    raise exception 'A2: an ended assignment still authorised approval';
  end if;
  if position('not authorized' in v_error) = 0 then
    raise exception 'A2: expected a not-authorized refusal for the ended assignment, got: %', v_error;
  end if;

  -- 4. The assigned trainer can approve.
  perform set_config('request.jwt.claim.sub', v_assigned_trainer::text, true);
  perform public.approve_assessment(v_group1_assessment);

  select approved_at, approved_by into v_approved_at, v_approved_by
    from public.assessments where id = v_group1_assessment;
  if v_approved_at is null then
    raise exception 'A2: the assigned trainer could not approve an assessment in their group';
  end if;
  if v_approved_by is distinct from v_assigned_trainer then
    raise exception 'A2: approval recorded the wrong actor: %', v_approved_by;
  end if;

  -- 5. An administrator can approve on the assigned trainer's behalf.
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform public.approve_assessment(v_group2_assessment);

  select approved_by into v_approved_by
    from public.assessments where id = v_group2_assessment;
  if v_approved_by is distinct from v_admin then
    raise exception 'A2: administrative approval recorded the wrong actor: %', v_approved_by;
  end if;

  -- 6. A second approval is refused.
  perform set_config('request.jwt.claim.sub', v_assigned_trainer::text, true);
  v_refused := false;
  begin
    perform public.approve_assessment(v_group1_assessment);
  exception when others then
    v_refused := true;
  end;
  if not v_refused then
    raise exception 'A2: an already approved assessment was approved twice';
  end if;

  -- 7. Regression guard: record_assessment still refuses a trainer who is not
  --    assigned to the enrollment's group, and still accepts the assigned one.
  perform set_config('request.jwt.claim.sub', v_unassigned_trainer::text, true);
  v_refused := false;
  begin
    perform public.record_assessment('eeeeeeee-0000-0000-0000-000000000001', 80, '{}'::jsonb, true, false, null);
  exception when others then
    v_refused := true;
    v_error := sqlerrm;
  end;
  if not v_refused then
    raise exception 'A2 regression: an unassigned trainer recorded an assessment';
  end if;
  if position('not authorized' in v_error) = 0 then
    raise exception 'A2 regression: expected a not-authorized refusal from record_assessment, got: %', v_error;
  end if;

  perform set_config('request.jwt.claim.sub', v_assigned_trainer::text, true);
  perform public.record_assessment('eeeeeeee-0000-0000-0000-000000000001', 80, '{}'::jsonb, true, false, null);

  raise notice 'PASS: assessment approval follows the trainer assignment, and active access is unchanged';
end;
$$;

rollback;
