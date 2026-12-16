-- National-ID trusted path (finding A11, option A): privileges, the removed
-- database key setting, the narrow write, the HMAC-only read, and the counters.
-- Synthetic data only; everything rolls back at the end.
begin;

-- Resolve pgcrypto wherever the platform installs it (public locally, extensions
-- on Supabase); the functions under test set the same search path themselves.
set local search_path = public, extensions;

do $$
declare
  v_n integer;
  v_i integer;
  v_attempts integer;
  v_src text := encode(digest('synthetic-source-a', 'sha256'), 'hex');
  v_src2 text := encode(digest('synthetic-source-b', 'sha256'), 'hex');
  v_hmac text := encode(digest('synthetic-national-id-1', 'sha256'), 'hex');
  v_hmac2 text := encode(digest('synthetic-national-id-2', 'sha256'), 'hex');
  v_sealed text := encode('\x01'::bytea || digest('synthetic-sealed-value', 'sha256'), 'hex');
  v_prosrc text;
  v_len integer;
begin
  -- 1. No client role can execute any trusted-path function.
  if has_function_privilege('anon', 'public.certificate_lookup_by_national_id(text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.certificate_lookup_by_national_id(text)', 'EXECUTE')
     or has_function_privilege('anon', 'public.upsert_student_private_data(uuid,text,text,date)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.upsert_student_private_data(uuid,text,text,date)', 'EXECUTE')
     or has_function_privilege('anon', 'public.certificate_lookup_source_hit(text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.certificate_lookup_source_hit(text)', 'EXECUTE') then
    raise exception 'a client role can execute a trusted-path function';
  end if;
  if not has_function_privilege('service_role', 'public.certificate_lookup_by_national_id(text)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.certificate_lookup_source_hit(text)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.upsert_student_private_data(uuid,text,text,date)', 'EXECUTE') then
    raise exception 'service_role cannot execute a trusted-path function';
  end if;
  raise notice 'PASS 01 the trusted-path functions are service_role only';

  -- 2. The database key setting is gone from the public lookup.
  select pr.prosrc into v_prosrc
    from pg_proc pr join pg_namespace n on n.oid = pr.pronamespace
   where n.nspname = 'public' and pr.proname = 'public_certificate_lookup' and pr.pronargs = 2;
  if v_prosrc ilike '%national_id_lookup_key%' then
    raise exception 'the public lookup still reads a database key setting';
  end if;
  raise notice 'PASS 02 no database key setting remains in the public lookup';

  -- 3. The public RPC refuses the keyed mode instead of answering it.
  update public.certificate_lookup_config set enabled = true, enabled_at = now() where id = true;
  begin
    perform * from public.public_certificate_lookup('national-id', '29001011234567');
    raise exception 'the public RPC still answers national-id searches';
  exception when insufficient_privilege then
    raise notice 'PASS 03 the public RPC refuses national-id mode and points at the trusted path';
  end;

  -- 4. Certificate-number search is unchanged.
  select count(*) into v_n from public.public_certificate_lookup('number', 'SYNTHETIC-CERT-001');
  if v_n <> 1 then
    raise exception 'certificate-number search returned % row(s)', v_n;
  end if;
  raise notice 'PASS 04 certificate-number search still answers';

  -- 5. The narrow write stores a sealed value and a 32-byte index.
  perform public.upsert_student_private_data(
    '00000000-0000-0000-0000-000000000001', v_sealed, v_hmac, '2001-01-01');

  select octet_length(national_id_ciphertext) into v_len
    from public.student_private_data
   where student_id = '00000000-0000-0000-0000-000000000001';
  if v_len <> 33 then
    raise exception 'stored ciphertext is % bytes', v_len;
  end if;
  if exists (
    select 1 from public.student_private_data
     where student_id = '00000000-0000-0000-0000-000000000001'
       and encode(national_id_lookup_hmac, 'hex') <> v_hmac
  ) then
    raise exception 'the stored index is not the one supplied';
  end if;
  raise notice 'PASS 05 the write path stores ciphertext and the supplied 32-byte index';

  -- 6. The read path answers for the matching HMAC.
  select count(*) into v_n from public.certificate_lookup_by_national_id(v_hmac);
  if v_n <> 1 then
    raise exception 'the read path returned % row(s) for the matching HMAC', v_n;
  end if;
  raise notice 'PASS 06 the read path answers for the matching HMAC';

  -- 7. A different HMAC returns nothing.
  select count(*) into v_n from public.certificate_lookup_by_national_id(v_hmac2);
  if v_n <> 0 then
    raise exception 'an unrelated HMAC matched % row(s)', v_n;
  end if;
  raise notice 'PASS 07 an unrelated HMAC returns zero rows';

  -- 8. The keyed path is throttled per value: ten attempts, the eleventh refused.
  for v_i in 1..9 loop
    perform * from public.certificate_lookup_by_national_id(v_hmac);
  end loop;
  begin
    perform * from public.certificate_lookup_by_national_id(v_hmac);
    raise exception 'the eleventh keyed lookup was allowed';
  exception when program_limit_exceeded then
    raise notice 'PASS 08 the keyed path is throttled per value (54000 on the eleventh)';
  end;

  -- 9. The source counter counts and passes the allowance.
  for v_i in 1..20 loop
    v_attempts := public.certificate_lookup_source_hit(v_src);
  end loop;
  if v_attempts <> 20 then
    raise exception 'the source counter reached % after twenty attempts', v_attempts;
  end if;
  v_attempts := public.certificate_lookup_source_hit(v_src);
  if v_attempts <> 21 then
    raise exception 'the source counter reached % on the twenty-first attempt', v_attempts;
  end if;
  raise notice 'PASS 09 the source counter increments past the allowance';

  -- 10. Sources are counted separately.
  if public.certificate_lookup_source_hit(v_src2) <> 1 then
    raise exception 'a second source did not start at one';
  end if;
  raise notice 'PASS 10 sources are counted separately';

  -- 11. The source window resets.
  update public.certificate_lookup_source_throttle
     set window_started_at = now() - interval '11 minutes'
   where source_hash = decode(v_src, 'hex');
  if public.certificate_lookup_source_hit(v_src) <> 1 then
    raise exception 'the source window did not reset';
  end if;
  raise notice 'PASS 11 the source window resets after ten minutes';

  -- 12. A short HMAC is refused.
  begin
    perform * from public.certificate_lookup_by_national_id('abcd');
    raise exception 'a short HMAC was accepted';
  exception when invalid_parameter_value then
    raise notice 'PASS 12 a short HMAC is refused';
  end;

  -- 13. A short sealed value is refused.
  begin
    perform public.upsert_student_private_data(
      '00000000-0000-0000-0000-000000000001', encode('\x0102'::bytea, 'hex'), v_hmac, '2001-01-01');
    raise exception 'a two-byte sealed value was accepted';
  exception when invalid_parameter_value then
    raise notice 'PASS 13 a short sealed value is refused';
  end;

  -- 14. One national ID cannot be indexed for two students.
  begin
    perform public.upsert_student_private_data(
      '00000000-0000-0000-0000-000000000002', v_sealed, v_hmac, '2002-02-02');
    raise exception 'a duplicate index was accepted';
  exception when unique_violation then
    raise notice 'PASS 14 the same index cannot be stored for a second student';
  end;
end;
$$;

-- 15. The counter tables are unreachable through the Data API.
do $$
begin
  if has_table_privilege('anon', 'public.certificate_lookup_source_throttle', 'SELECT')
     or has_table_privilege('authenticated', 'public.certificate_lookup_source_throttle', 'INSERT')
     or has_table_privilege('anon', 'public.certificate_lookup_throttle', 'SELECT') then
    raise exception 'a counter table is reachable by a client role';
  end if;
  if not (select relrowsecurity and relforcerowsecurity
            from pg_class where oid = 'public.certificate_lookup_source_throttle'::regclass) then
    raise exception 'row level security is not enabled and forced on the source counter';
  end if;
  raise notice 'PASS 15 the counter tables have no client grants and forced row level security';
end;
$$;

rollback;
