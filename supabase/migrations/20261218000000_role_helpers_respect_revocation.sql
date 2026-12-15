-- ===========================================================================
-- A1 — role helpers must ignore revoked role rows
-- Security review 2026-12-14, finding A1. Owner-approved fix order
-- (2026-12-14, item 1).
-- ===========================================================================
-- The role table keeps history: a role is revoked by setting `revoked_at`, the
-- row is never deleted. The four helper predicates below are what every RLS
-- policy and most privileged functions ask when they need to know whether the
-- caller holds a role, so they must answer for the *current* grant only.
--
-- Before this migration they tested user_id and role and ignored revoked_at, so
-- a revoked administrator still satisfied every administrative policy, a
-- revoked trainer still satisfied the trainer write policies, and a revoked
-- guardian still satisfied the linked-student read policies. `has_grant()`
-- already filtered revoked supervisor grants, and the privileged functions
-- filter it in their own bodies, so the gap was limited to these four
-- predicates and everything built on them.
--
-- Scope: definitions only. No policy, grant or table changes; `create or
-- replace function` keeps the existing EXECUTE grants and the existing owner.
-- ===========================================================================

begin;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
      from public.user_roles
     where user_id = auth.uid()
       and role = 'admin'
       and revoked_at is null
  );
$$;

create or replace function public.is_supervisor() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
      from public.user_roles
     where user_id = auth.uid()
       and role = 'supervisor'
       and revoked_at is null
  );
$$;

create or replace function public.is_trainer() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
      from public.user_roles
     where user_id = auth.uid()
       and role = 'trainer'
       and revoked_at is null
  );
$$;

create or replace function public.is_guardian() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
      from public.user_roles
     where user_id = auth.uid()
       and role = 'guardian'
       and revoked_at is null
  );
$$;

commit;
