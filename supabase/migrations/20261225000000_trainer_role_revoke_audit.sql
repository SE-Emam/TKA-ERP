-- ===========================================================================
-- A9 follow-up - a callable trainer-role revocation that writes an audit event
-- Security review 2026-12-14, finding A9. Manager decision, 15 December 2026:
-- log at function level inside the same transaction, never with a table trigger.
-- ===========================================================================
-- Until now a trainer role was only ever revoked by updating public.user_roles
-- directly, which the two trigger functions in 20261111000000 validate but do
-- not audit, so no function-level call site existed to log trainers.role_revoke.
--
-- This adds the callable counterpart to assign_trainer_role, with the same
-- authorisation and the same self-service guard, and it writes exactly one
-- trainers.role_revoke row when a role row actually changed. A refused call
-- writes nothing; a repeat call changes nothing and writes nothing.
--
-- The assign key stays trainers.role_grant, unchanged, as decided.
--
-- Revoking the role does not delete trainer assignments or group memberships.
-- The role predicates require a live role with revoked_at null, so access closes
-- on the next call (A1), and the assignment rows remain as history.
-- ===========================================================================

begin;

create or replace function public.revoke_trainer_role(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if p_user_id is null then raise exception 'account_not_found'; end if;
  if not (
    public.is_admin()
    or public.has_grant(v_actor, 'trainers.manage', 'all', null)
  ) then
    raise exception 'not authorized: admin or trainers.manage grant required';
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'account_not_found';
  end if;
  if p_user_id = v_actor and not public.is_admin() then
    raise exception 'self_role_revocation_forbidden: لا يمكن للمشرف سحب دوره بنفسه';
  end if;

  update public.user_roles
     set revoked_at = now()
   where user_id = p_user_id
     and role = 'trainer'
     and revoked_at is null;

  if found then
    perform public.log_audit_event('trainers.role_revoke', 'user_role', p_user_id, '{}'::jsonb);
  end if;
end;
$$;

revoke all on function public.revoke_trainer_role(uuid) from public;
grant execute on function public.revoke_trainer_role(uuid) to authenticated;

commit;
