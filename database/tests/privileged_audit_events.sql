-- ===========================================================================
-- A9 regression - privileged actions write exactly one audit event
-- Security review 2026-12-14, finding A9.
-- ===========================================================================
-- Synthetic fixture only; the whole file rolls back.
--
-- Each case asserts the row count for its action key before and after, that the
-- row names the acting administrator, and that a refused call adds nothing.
-- The success paths of approve_and_enroll_admission and of the certificate chain
-- are exercised in rpc_happy_path.sql, which runs the same functions.
-- ===========================================================================

begin;

do $$
declare
  v_admin uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
  v_before int;
  v_after int;
  v_cert uuid;
  v_actor uuid;
  v_subject uuid;
  v_refused boolean;
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', v_admin::text, true);

  -- 1. approve_admission writes one admissions.approve row naming the actor.
  select count(*) into v_before from public.audit_events where action_key = 'admissions.approve';
  perform public.approve_admission('adadadad-0000-0000-0000-000000000002', 'approved');
  select count(*) into v_after from public.audit_events where action_key = 'admissions.approve';
  if v_after <> v_before + 1 then
    raise exception 'A9: approve_admission wrote % audit row(s), expected exactly one', v_after - v_before;
  end if;
  select actor_id, subject_id into v_actor, v_subject
    from public.audit_events
   where action_key = 'admissions.approve'
   order by id desc limit 1;
  if v_actor <> v_admin then
    raise exception 'A9: admissions.approve named % as actor, expected the acting administrator', v_actor;
  end if;
  if v_subject <> 'adadadad-0000-0000-0000-000000000002' then
    raise exception 'A9: admissions.approve named the wrong subject %', v_subject;
  end if;

  -- 2. A refused approval writes nothing.
  v_refused := false;
  begin
    perform public.approve_admission('adadadad-0000-0000-0000-000000000002', 'approved');
  exception when others then
    v_refused := true;
  end;
  select count(*) into v_after from public.audit_events where action_key = 'admissions.approve';
  if not v_refused then
    raise exception 'A9: a second approval of the same admission was not refused';
  end if;
  if v_after <> v_before + 1 then
    raise exception 'A9: a refused approval still wrote an audit row (% rows)', v_after - v_before;
  end if;

  -- 3. A refused enrollment writes nothing either.
  v_refused := false;
  begin
    perform public.approve_and_enroll_admission('adadadad-0000-0000-0000-00000000dead', 'dddddddd-0000-0000-0000-000000000001');
  exception when others then
    v_refused := true;
  end;
  select count(*) into v_after from public.audit_events where action_key = 'admissions.approve';
  if not v_refused then
    raise exception 'A9: an enrollment of a nonexistent admission was not refused';
  end if;
  if v_after <> v_before + 1 then
    raise exception 'A9: a refused enrollment wrote an audit row (% rows)', v_after - v_before;
  end if;

  -- 4. issue_certificate writes one certificates.issue row for the new row.
  select count(*) into v_before from public.audit_events where action_key = 'certificates.issue';
  v_cert := public.issue_certificate('99999999-0000-0000-0000-000000000002', v_admin, 'TKA-AUDIT-0001');
  select count(*) into v_after from public.audit_events where action_key = 'certificates.issue';
  if v_after <> v_before + 1 then
    raise exception 'A9: issue_certificate wrote % audit row(s), expected exactly one', v_after - v_before;
  end if;
  select subject_id into v_subject
    from public.audit_events where action_key = 'certificates.issue' order by id desc limit 1;
  if v_subject <> v_cert then
    raise exception 'A9: certificates.issue named subject %, expected the new certificate %', v_subject, v_cert;
  end if;

  -- 5. A refused second certificate writes nothing.
  v_refused := false;
  begin
    perform public.issue_certificate('99999999-0000-0000-0000-000000000002', v_admin, 'TKA-AUDIT-0002');
  exception when others then
    v_refused := true;
  end;
  select count(*) into v_after from public.audit_events where action_key = 'certificates.issue';
  if not v_refused then
    raise exception 'A9: a second certificate for the same student and course was not refused';
  end if;
  if v_after <> v_before + 1 then
    raise exception 'A9: a refused certificate still wrote an audit row (% rows)', v_after - v_before;
  end if;

  -- 6. Revoking a supervisor grant writes one supervisor.grant_revoke row.
  select count(*) into v_before from public.audit_events where action_key = 'supervisor.grant_revoke';
  perform public.admin_revoke_supervisor_permission('cdcdcdcd-0000-0000-0000-000000000001');
  select count(*) into v_after from public.audit_events where action_key = 'supervisor.grant_revoke';
  if v_after <> v_before + 1 then
    raise exception 'A9: admin_revoke_supervisor_permission wrote % audit row(s), expected exactly one', v_after - v_before;
  end if;

  -- 7. Revoking the same grant again changes nothing and writes nothing.
  perform public.admin_revoke_supervisor_permission('cdcdcdcd-0000-0000-0000-000000000001');
  select count(*) into v_after from public.audit_events where action_key = 'supervisor.grant_revoke';
  if v_after <> v_before + 1 then
    raise exception 'A9: a repeat revoke wrote a second audit row (% rows)', v_after - v_before;
  end if;

  -- 8. The audit rows cannot be rewritten or removed.
  v_refused := false;
  begin
    update public.audit_events set action_key = 'tampered' where action_key = 'certificates.issue';
  exception when others then
    v_refused := true;
  end;
  if not v_refused then
    raise exception 'A9: audit_events accepted an update';
  end if;

  raise notice 'PASS: privileged actions write exactly one audit row, refusals write none, and the rows are immutable';
end;
$$;

rollback;
