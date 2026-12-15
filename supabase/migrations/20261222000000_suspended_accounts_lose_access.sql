-- ===========================================================================
-- A5 — a suspended, disabled or closed account loses its access
-- Security review 2026-12-14, finding A5.
-- ===========================================================================
-- `account_states` recorded a status and nothing consulted it: no policy and no
-- function asked whether the account was allowed to act. A suspended user kept
-- every permission their role and grants gave them, including reading their own
-- records and calling the privileged functions.
--
-- This migration adds the missing decision in two places, because there are two
-- ways to reach data:
--
--   1. The Data API. A restrictive policy is attached to every table in the
--      public schema, covering reads and direct writes. Restrictive policies
--      are ANDed with the permissive ones, so a blocked account reads and
--      writes nothing even where a policy would otherwise allow the row, and
--      no existing policy is rewritten.
--
--   2. Privileged functions. They are SECURITY DEFINER, so the policy above does
--      not stand in their way. The four role predicates they rely on now also
--      require an active account, which covers every function that asks
--      is_admin(), is_supervisor(), is_trainer() or is_guardian().
--
-- Semantics: only the latest account_states row counts. 'suspended', 'disabled'
-- and 'closed' block. 'active', 'pending' and no row at all do not, so a fresh
-- signup is not locked out and nothing that works today changes.
--
-- Ordering note: the four predicates restated here also carry the revoked_at
-- condition from migration 20261218000000 (finding A1). The two migrations can
-- land in either order; this one supersedes that definition when it runs later.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. The decision.
-- ---------------------------------------------------------------------------
create or replace function public.account_access_blocked(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select s.status in ('suspended', 'disabled', 'closed')
        from public.account_states s
       where s.user_id = p_user_id
       order by s.changed_at desc
       limit 1
    ),
    false
  );
$$;

revoke all on function public.account_access_blocked(uuid) from public;
grant execute on function public.account_access_blocked(uuid) to authenticated;

create or replace function public.is_current_account_active()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
     and not public.account_access_blocked(auth.uid());
$$;

revoke all on function public.is_current_account_active() from public;
grant execute on function public.is_current_account_active() to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Reads: one restrictive policy per table, ANDed with the existing ones.
--    `anon` is untouched, so the public catalogue keeps working.
--    The guard is `for all`, so a blocked account cannot reach the
--    self-service write policies either (own-profile update, own admission
--    insert).
--
--    certificate_lookup_config is skipped on purpose. It has no permissive
--    policy and no client grants, so it is already unreachable, and
--    verification.sql asserts that it carries no policy at all so the rollout
--    gate cannot be read or flipped through the Data API.
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  for t in
    select tablename
      from pg_tables
     where schemaname = 'public'
       and tablename <> 'certificate_lookup_config'
  loop
    execute format('drop policy if exists account_active_guard on public.%I', t);
    execute format(
      'create policy account_active_guard on public.%I as restrictive for all to authenticated using (public.is_current_account_active()) with check (public.is_current_account_active())',
      t
    );
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Privileged functions: the role predicates also require an active account.
-- ---------------------------------------------------------------------------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_current_account_active()
     and exists (
       select 1 from public.user_roles
        where user_id = auth.uid() and role = 'admin' and revoked_at is null
     );
$$;

create or replace function public.is_supervisor() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_current_account_active()
     and exists (
       select 1 from public.user_roles
        where user_id = auth.uid() and role = 'supervisor' and revoked_at is null
     );
$$;

create or replace function public.is_trainer() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_current_account_active()
     and exists (
       select 1 from public.user_roles
        where user_id = auth.uid() and role = 'trainer' and revoked_at is null
     );
$$;

create or replace function public.is_guardian() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_current_account_active()
     and exists (
       select 1 from public.user_roles
        where user_id = auth.uid() and role = 'guardian' and revoked_at is null
     );
$$;

commit;
