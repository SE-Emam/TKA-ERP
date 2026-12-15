-- ===========================================================================
-- A1 regression — role revocation must take effect
-- Security review 2026-12-14, finding A1.
-- ===========================================================================
-- Runs against the synthetic fixture built by the migrations, in a single
-- transaction that rolls back, so no state survives this file.
--
-- What it asserts:
--   1. an active role keeps the access it had (no regression);
--   2. after `revoked_at` is set on the same role row, the helper predicate
--      answers false and the policies built on it stop returning other people's
--      rows, while the user's own row remains readable.
--
-- Row counts are measured, not hardcoded: the totals are read as the session
-- superuser (RLS bypassed) before any impersonation, so the file keeps working
-- when the synthetic fixture grows.
--
-- Not covered here: a supervisor reading their own grant rows. That policy is
-- keyed on the row's supervisor id rather than on the supervisor role, so
-- revoking the role does not change it. The supervisor assertions below cover
-- the predicate only.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 0. Fixture totals, read with RLS bypassed.
-- ---------------------------------------------------------------------------
create temp table rv_totals as
  select (select count(*)::int from public.profiles) as profiles,
         (select count(*)::int from public.lessons) as lessons;

-- ---------------------------------------------------------------------------
-- 1. Baseline: active roles.
-- ---------------------------------------------------------------------------
set local role authenticated;

select set_config('request.jwt.claim.role', 'authenticated', true);

select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', true);
create temp table rv_active_admin_profiles as select count(*)::int as n from public.profiles;
create temp table rv_active_admin_fn as select public.is_admin() as v;

select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000002', true);
create temp table rv_active_supervisor_fn as select public.is_supervisor() as v;

select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000003', true);
create temp table rv_active_trainer_lessons as select count(*)::int as n from public.lessons;
create temp table rv_active_trainer_fn as select public.is_trainer() as v;

select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000005', true);
create temp table rv_active_guardian_enrollments as select count(*)::int as n from public.enrollments;
create temp table rv_active_guardian_fn as select public.is_guardian() as v;

reset role;

-- ---------------------------------------------------------------------------
-- 2. Revoke each role the way the administrative functions revoke it: the row
--    stays, `revoked_at` is set. A superuser bypasses RLS for this write.
-- ---------------------------------------------------------------------------
update public.user_roles
   set revoked_at = now()
 where revoked_at is null
   and user_id in (
     'aaaaaaaa-0000-0000-0000-000000000001',
     'aaaaaaaa-0000-0000-0000-000000000002',
     'aaaaaaaa-0000-0000-0000-000000000003',
     'aaaaaaaa-0000-0000-0000-000000000005'
   );

-- ---------------------------------------------------------------------------
-- 3. Same sessions, after revocation.
-- ---------------------------------------------------------------------------
set local role authenticated;

select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', true);
create temp table rv_revoked_admin_profiles as select count(*)::int as n from public.profiles;
create temp table rv_revoked_admin_fn as select public.is_admin() as v;
create temp table rv_revoked_admin_grant as
  select public.has_grant('aaaaaaaa-0000-0000-0000-000000000001', 'certificates.issue', 'all', null) as v;

select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000002', true);
create temp table rv_revoked_supervisor_fn as select public.is_supervisor() as v;

select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000003', true);
create temp table rv_revoked_trainer_lessons as select count(*)::int as n from public.lessons;
create temp table rv_revoked_trainer_fn as select public.is_trainer() as v;

select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000005', true);
create temp table rv_revoked_guardian_enrollments as select count(*)::int as n from public.enrollments;
create temp table rv_revoked_guardian_fn as select public.is_guardian() as v;

reset role;

-- ---------------------------------------------------------------------------
-- 4. Assertions.
-- ---------------------------------------------------------------------------
do $$
declare
  v_total_profiles int;
  v_active_admin_profiles int;
  v_revoked_admin_profiles int;
  v_active_trainer_lessons int;
  v_revoked_trainer_lessons int;
  v_active_guardian_enrollments int;
  v_revoked_guardian_enrollments int;
begin
  select profiles into v_total_profiles from rv_totals;
  select n into v_active_admin_profiles from rv_active_admin_profiles;
  select n into v_revoked_admin_profiles from rv_revoked_admin_profiles;
  select n into v_active_trainer_lessons from rv_active_trainer_lessons;
  select n into v_revoked_trainer_lessons from rv_revoked_trainer_lessons;
  select n into v_active_guardian_enrollments from rv_active_guardian_enrollments;
  select n into v_revoked_guardian_enrollments from rv_revoked_guardian_enrollments;

  -- 1. Active roles unchanged.
  if not (select v from rv_active_admin_fn) then
    raise exception 'A1 baseline: is_admin() must be true for an active admin';
  end if;
  if not (select v from rv_active_supervisor_fn) then
    raise exception 'A1 baseline: is_supervisor() must be true for an active supervisor';
  end if;
  if not (select v from rv_active_trainer_fn) then
    raise exception 'A1 baseline: is_trainer() must be true for an active trainer';
  end if;
  if not (select v from rv_active_guardian_fn) then
    raise exception 'A1 baseline: is_guardian() must be true for an active guardian';
  end if;

  if v_total_profiles < 2 then
    raise exception 'A1 baseline: the fixture needs at least two profiles, found %', v_total_profiles;
  end if;
  if v_active_admin_profiles <> v_total_profiles then
    raise exception 'A1 baseline: active admin expected % profiles, got %',
      v_total_profiles, v_active_admin_profiles;
  end if;
  if v_active_trainer_lessons < 1 then
    raise exception 'A1 baseline: active trainer expected at least one lesson, got %',
      v_active_trainer_lessons;
  end if;
  if v_active_guardian_enrollments < 1 then
    raise exception 'A1 baseline: active guardian expected at least one enrollment, got %',
      v_active_guardian_enrollments;
  end if;

  -- 2. Revoked roles lose their role-based access.
  if (select v from rv_revoked_admin_fn) then
    raise exception 'A1: is_admin() must be false once the admin role row is revoked';
  end if;
  if (select v from rv_revoked_supervisor_fn) then
    raise exception 'A1: is_supervisor() must be false once the supervisor role row is revoked';
  end if;
  if (select v from rv_revoked_trainer_fn) then
    raise exception 'A1: is_trainer() must be false once the trainer role row is revoked';
  end if;
  if (select v from rv_revoked_guardian_fn) then
    raise exception 'A1: is_guardian() must be false once the guardian role row is revoked';
  end if;

  -- A revoked admin keeps only the profile row that belongs to them, never the
  -- other accounts the administrative policy used to expose.
  if v_revoked_admin_profiles <> 1 then
    raise exception 'A1: revoked admin expected 1 own profile row, got %', v_revoked_admin_profiles;
  end if;
  if v_revoked_trainer_lessons <> 0 then
    raise exception 'A1: revoked trainer expected 0 lesson rows, got %', v_revoked_trainer_lessons;
  end if;
  if v_revoked_guardian_enrollments <> 0 then
    raise exception 'A1: revoked guardian expected 0 enrollment rows, got %', v_revoked_guardian_enrollments;
  end if;

  -- A revoked admin must not carry administrative weight into has_grant().
  if (select v from rv_revoked_admin_grant) then
    raise exception 'A1: has_grant() must be false for a revoked admin holding no grant';
  end if;

  raise notice 'PASS: role revocation removes role-based access and leaves active roles unchanged';
end;
$$;

rollback;
