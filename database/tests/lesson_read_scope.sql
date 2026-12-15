-- ===========================================================================
-- A8 regression — lesson reads follow the trainer's assignment
-- Security review 2026-12-14, finding A8.
-- ===========================================================================
-- Synthetic fixture only; the whole file rolls back.
--
-- Fixture: trainer …0003 is assigned to groups …0001 and …0002; a second trainer
-- is created here and assigned to group …0002 only; student …0004 belongs to
-- both groups. Counts are measured against those two groups rather than the
-- whole table, because other suites add groups and lessons of their own.
-- ===========================================================================

begin;

-- Superuser baselines, read before any impersonation (RLS bypassed).
create temp table a8_baseline as
  select
    (select count(*)::int from public.lessons where group_id in ('dddddddd-0000-0000-0000-000000000001','dddddddd-0000-0000-0000-000000000002')) as seeded_group_lessons,
    (select count(*)::int from public.lessons where group_id = 'dddddddd-0000-0000-0000-000000000001') as group1_lessons,
    (select count(*)::int from public.lessons where group_id = 'dddddddd-0000-0000-0000-000000000002') as group2_lessons,
    (select count(*)::int from public.lessons) as all_lessons;

insert into auth.users (id) values ('aaaaaaaa-0000-0000-0000-0000000000a8');

insert into public.user_roles (user_id, role, granted_by)
values ('aaaaaaaa-0000-0000-0000-0000000000a8', 'trainer', 'aaaaaaaa-0000-0000-0000-000000000001');

insert into public.trainer_assignments (id, group_id, trainer_id, subject, assigned_by)
values ('55555555-0000-0000-0000-0000000000a8', 'dddddddd-0000-0000-0000-000000000002',
        'aaaaaaaa-0000-0000-0000-0000000000a8', 'Second Subject',
        'aaaaaaaa-0000-0000-0000-000000000001');

set local role authenticated;

select set_config('request.jwt.claim.role', 'authenticated', true);

-- Trainer assigned to both seeded groups.
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000003', true);
create temp table a8_both_groups as
  select count(*) filter (where group_id in ('dddddddd-0000-0000-0000-000000000001','dddddddd-0000-0000-0000-000000000002'))::int as seeded_group_lessons,
         count(*) filter (where group_id not in ('dddddddd-0000-0000-0000-000000000001','dddddddd-0000-0000-0000-000000000002'))::int as other_group_lessons
    from public.lessons;

-- Trainer assigned to group …0002 only.
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-0000000000a8', true);
create temp table a8_one_group as
  select count(*) filter (where group_id = 'dddddddd-0000-0000-0000-000000000001')::int as group1_lessons,
         count(*) filter (where group_id = 'dddddddd-0000-0000-0000-000000000002')::int as group2_lessons,
         count(*) filter (where group_id not in ('dddddddd-0000-0000-0000-000000000001','dddddddd-0000-0000-0000-000000000002'))::int as other_group_lessons
    from public.lessons;

-- Student in both groups.
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000004', true);
create temp table a8_student as
  select count(*) filter (where group_id in ('dddddddd-0000-0000-0000-000000000001','dddddddd-0000-0000-0000-000000000002'))::int as seeded_group_lessons
    from public.lessons;

-- Administrator.
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', true);
create temp table a8_admin as
  select count(*)::int as all_lessons from public.lessons;

reset role;

do $$
declare
  v_seeded int; v_g1 int; v_g2 int; v_all int;
  v_both_seeded int; v_both_other int;
  v_one_g1 int; v_one_g2 int; v_one_other int;
  v_student_seeded int;
  v_admin_all int;
begin
  select seeded_group_lessons, group1_lessons, group2_lessons, all_lessons
    into v_seeded, v_g1, v_g2, v_all from a8_baseline;
  select seeded_group_lessons, other_group_lessons into v_both_seeded, v_both_other from a8_both_groups;
  select group1_lessons, group2_lessons, other_group_lessons into v_one_g1, v_one_g2, v_one_other from a8_one_group;
  select seeded_group_lessons into v_student_seeded from a8_student;
  select all_lessons into v_admin_all from a8_admin;

  if v_seeded < 1 then
    raise exception 'A8 baseline: the fixture has no lessons in the seeded groups';
  end if;

  -- 1. The trainer assigned to both groups keeps both groups.
  if v_both_seeded <> v_seeded then
    raise exception 'A8 baseline: the assigned trainer expected % seeded-group lessons, got %', v_seeded, v_both_seeded;
  end if;
  if v_both_other <> 0 then
    raise exception 'A8 baseline: the assigned trainer read % lesson(s) of groups they are not assigned to', v_both_other;
  end if;

  -- 2. The trainer assigned to one group sees that group only.
  if v_one_g1 <> 0 then
    raise exception 'A8: a trainer assigned only to group …0002 still read % lesson(s) of group …0001', v_one_g1;
  end if;
  if v_one_g2 <> v_g2 then
    raise exception 'A8: the trainer assigned to group …0002 expected % lessons there, got %', v_g2, v_one_g2;
  end if;
  if v_one_other <> 0 then
    raise exception 'A8: a single-group trainer read % lesson(s) of other groups', v_one_other;
  end if;

  -- 3. A student in both groups is unchanged.
  if v_student_seeded <> v_seeded then
    raise exception 'A8 baseline: the student expected % seeded-group lessons, got %', v_seeded, v_student_seeded;
  end if;

  -- 4. An administrator is unchanged.
  if v_admin_all <> v_all then
    raise exception 'A8 baseline: an administrator expected % lessons, got %', v_all, v_admin_all;
  end if;

  raise notice 'PASS: lesson reads follow the trainer assignment, and active access is unchanged';
end;
$$;

rollback;
