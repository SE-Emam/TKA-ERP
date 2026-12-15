-- ===========================================================================
-- A9 follow-up regression - trainer role revocation writes exactly one event
-- Security review 2026-12-14, finding A9. Manager decision, 15 December 2026.
-- ===========================================================================
-- Synthetic fixture only; the whole file rolls back.
--
-- Asserts one trainers.role_revoke row naming the acting administrator on a real
-- revocation, no row on a repeat call, and no row when the caller is refused.
-- It also checks that the revocation actually closes trainer access (A1).
-- ===========================================================================

begin;

do $$
declare
  v_admin uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
  v_trainer uuid := 'aaaaaaaa-0000-0000-0000-000000000003';
  v_student uuid := 'aaaaaaaa-0000-0000-0000-000000000004';
  v_before int;
  v_after int;
  v_actor uuid;
  v_subject uuid;
  v_refused boolean;
  v_still_trainer boolean;
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  -- 1. An administrator revokes the trainer role: exactly one row, right actor.
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  select count(*) into v_before from public.audit_events where action_key = 'trainers.role_revoke';
  perform public.revoke_trainer_role(v_trainer);
  select count(*) into v_after from public.audit_events where action_key = 'trainers.role_revoke';
  if v_after <> v_before + 1 then
    raise exception 'A9: revoke_trainer_role wrote % audit row(s), expected exactly one', v_after - v_before;
  end if;
  select actor_id, subject_id into v_actor, v_subject
    from public.audit_events where action_key = 'trainers.role_revoke' order by id desc limit 1;
  if v_actor <> v_admin then
    raise exception 'A9: trainers.role_revoke named % as actor, expected the acting administrator', v_actor;
  end if;
  if v_subject <> v_trainer then
    raise exception 'A9: trainers.role_revoke named the wrong subject %', v_subject;
  end if;

  -- 2. The revocation really closed the trainer access.
  perform set_config('request.jwt.claim.sub', v_trainer::text, true);
  v_still_trainer := public.is_trainer();
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  if v_still_trainer then
    raise exception 'A9: the revoked trainer still passes is_trainer()';
  end if;

  -- 3. A repeat revocation changes nothing and writes nothing.
  perform public.revoke_trainer_role(v_trainer);
  select count(*) into v_after from public.audit_events where action_key = 'trainers.role_revoke';
  if v_after <> v_before + 1 then
    raise exception 'A9: a repeat revocation wrote a second audit row (% rows)', v_after - v_before;
  end if;

  -- 4. A refused call writes nothing: a student holds no trainers.manage grant.
  perform set_config('request.jwt.claim.sub', v_student::text, true);
  v_refused := false;
  begin
    perform public.revoke_trainer_role(v_trainer);
  exception when others then
    v_refused := true;
  end;
  if not v_refused then
    raise exception 'A9: a student was allowed to revoke a trainer role';
  end if;

  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  select count(*) into v_after from public.audit_events where action_key = 'trainers.role_revoke';
  if v_after <> v_before + 1 then
    raise exception 'A9: a refused revocation wrote an audit row (% rows)', v_after - v_before;
  end if;

  raise notice 'PASS: trainer role revocation writes exactly one audit row, and a repeat or a refused call writes none';
end;
$$;

rollback;
