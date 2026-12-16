-- Guardian contact intake: the per-source counter used by the edge function,
-- and proof that the gate is still the authority. Rolls back.
begin;

-- Resolve pgcrypto wherever the platform installs it (public locally, extensions
-- on Supabase); the functions under test set the same search path themselves.
set local search_path = public, extensions;

do $$
declare
  v_i integer;
  v_attempts integer;
  v_src text := encode(digest('synthetic-contact-source-a', 'sha256'), 'hex');
  v_src2 text := encode(digest('synthetic-contact-source-b', 'sha256'), 'hex');
begin
  -- 1. The gate ships closed and the database refuses the write.
  if public.contact_requests_accepting() then
    raise exception 'the intake gate is open';
  end if;
  -- The insert is attempted as the anonymous role, which is the role the
  -- Data API uses; the owner would bypass the policy.
  declare
    v_result text;
  begin
    begin
      set local role anon;
      insert into public.contact_requests (guardian_name, phone, locale, consent_given)
      values ('Synthetic Guardian', '+201000000000', 'ar', true);
      v_result := 'allowed';
    exception when others then
      v_result := 'denied:' || sqlstate;
    end;
    reset role;
    if v_result <> 'denied:42501' then
      raise exception 'the gate is closed but the insert was %', v_result;
    end if;
  end;
  raise notice 'PASS 01 the gate is closed and the anonymous insert is refused';

  -- 2. The counter is service_role only.
  if has_function_privilege('anon', 'public.contact_request_source_hit(text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.contact_request_source_hit(text)', 'EXECUTE') then
    raise exception 'a client role can call the source counter';
  end if;
  if not has_function_privilege('service_role', 'public.contact_request_source_hit(text)', 'EXECUTE') then
    raise exception 'service_role cannot call the source counter';
  end if;
  raise notice 'PASS 02 the source counter is service_role only';

  -- 3. Ten attempts are counted, the eleventh is visible as over the allowance.
  for v_i in 1..10 loop
    v_attempts := public.contact_request_source_hit(v_src);
  end loop;
  if v_attempts <> 10 then
    raise exception 'the counter reached % after ten attempts', v_attempts;
  end if;
  v_attempts := public.contact_request_source_hit(v_src);
  if v_attempts <> 11 then
    raise exception 'the counter reached % on the eleventh attempt', v_attempts;
  end if;
  raise notice 'PASS 03 the counter increments and passes the allowance on the eleventh';

  -- 4. Sources are counted separately.
  if public.contact_request_source_hit(v_src2) <> 1 then
    raise exception 'a second source did not start at one';
  end if;
  raise notice 'PASS 04 sources are counted separately';

  -- 5. The window resets after an hour.
  update public.contact_request_source_throttle
     set window_started_at = now() - interval '61 minutes'
   where source_hash = decode(v_src, 'hex');
  if public.contact_request_source_hit(v_src) <> 1 then
    raise exception 'the source window did not reset';
  end if;
  raise notice 'PASS 05 the source window resets after an hour';

  -- 6. A short key is refused.
  begin
    perform public.contact_request_source_hit('abcd');
    raise exception 'a short source key was accepted';
  exception when invalid_parameter_value then
    raise notice 'PASS 06 a short source key is refused';
  end;
end;
$$;

-- 7. The table is not reachable through the Data API.
do $$
begin
  if has_table_privilege('anon', 'public.contact_request_source_throttle', 'SELECT')
     or has_table_privilege('authenticated', 'public.contact_request_source_throttle', 'INSERT') then
    raise exception 'the contact counter table is reachable by a client role';
  end if;
  if not (select relrowsecurity and relforcerowsecurity
            from pg_class where oid = 'public.contact_request_source_throttle'::regclass) then
    raise exception 'row level security is not enabled and forced on the contact counter';
  end if;
  raise notice 'PASS 07 the contact counter has no client grants and forced row level security';
end;
$$;

rollback;
