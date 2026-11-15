-- Security hardening assertions (architecture review 2026-11-06, V3 + V4).
-- Synthetic data only; the whole block rolls back.
begin;

do $$
declare
  v_supervisor uuid := '00000000-0000-0000-0000-000000000004';
  v_student uuid := '00000000-0000-0000-0000-000000000001';
begin
  -- V3: has_grant must refuse to report on another user's grants.
  -- Simulate a signed-in caller by setting the request claims.
  perform set_config('request.jwt.claim.sub', v_student::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  begin
    perform public.has_grant(v_supervisor, 'certificates.issue', 'all', null);
    raise exception 'expected has_grant to refuse a foreign user id';
  exception
    when insufficient_privilege then null;
  end;

  -- The caller's own id must still answer normally (no exception).
  perform public.has_grant(v_student, 'certificates.issue', 'all', null);

  -- V4: the 2-argument overload (local number minting) is gone.
  if exists (
    select 1 from pg_proc pr
      join pg_namespace ns on ns.oid = pr.pronamespace
     where ns.nspname = 'public'
       and pr.proname = 'issue_certificate'
       and pr.pronargs = 2
  ) then
    raise exception 'issue_certificate(uuid, uuid) still exists; it mints local numbers';
  end if;

  -- And the surviving signature requires the Google-issued number.
  if not exists (
    select 1 from pg_proc pr
      join pg_namespace ns on ns.oid = pr.pronamespace
     where ns.nspname = 'public'
       and pr.proname = 'issue_certificate'
       and pr.pronargs = 3
  ) then
    raise exception 'issue_certificate(uuid, uuid, text) is missing';
  end if;

  raise notice 'PASS: grant scoping and certificate numbering hardening';
end;
$$;

rollback;
