-- Per-value attempt throttle on the public certificate lookup (G1).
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
begin
  -- Gate closed first: the throttle must not change the gate behaviour.
  begin
    perform * from public.public_certificate_lookup('number', 'SYNTHETIC-CERT-001');
    raise exception 'expected the closed gate to refuse';
  exception when insufficient_privilege then
    raise notice 'PASS 01 the closed gate still refuses before any counter is written';
  end;

  select count(*) into v_n from public.certificate_lookup_throttle;
  if v_n <> 0 then
    raise exception 'a refused call wrote % throttle row(s)', v_n;
  end if;
  raise notice 'PASS 02 a call refused by the gate writes no counter';

  update public.certificate_lookup_config
     set enabled = true, enabled_at = now()
   where id = true;

  -- Ten attempts on one value are allowed and still answer normally.
  for v_i in 1..10 loop
    perform * from public.public_certificate_lookup('number', 'SYNTHETIC-CERT-001');
  end loop;
  select attempts into v_attempts
    from public.certificate_lookup_throttle
   where value_hash = digest('number:SYNTHETIC-CERT-001', 'sha256');
  if v_attempts <> 10 then
    raise exception 'expected 10 counted attempts, found %', v_attempts;
  end if;
  raise notice 'PASS 03 ten attempts on one value are allowed and counted';

  -- The eleventh is refused, generically.
  begin
    perform * from public.public_certificate_lookup('number', 'SYNTHETIC-CERT-001');
    raise exception 'the eleventh attempt was allowed';
  exception when program_limit_exceeded then
    raise notice 'PASS 04 the eleventh attempt on the same value is refused (54000)';
  end;

  -- A value that does not exist is throttled in exactly the same way, so the
  -- refusal is not an existence oracle.
  for v_i in 1..10 loop
    perform * from public.public_certificate_lookup('number', 'NO-SUCH-CERT-000');
  end loop;
  begin
    perform * from public.public_certificate_lookup('number', 'NO-SUCH-CERT-000');
    raise exception 'an unknown value was not throttled';
  exception when program_limit_exceeded then
    raise notice 'PASS 05 an unknown value is throttled identically';
  end;

  -- The searched value is never stored in the clear: the table has no text
  -- column at all, and every key is a 32-byte digest.
  select count(*) into v_n
    from information_schema.columns
   where table_schema = 'public'
     and table_name = 'certificate_lookup_throttle'
     and data_type in ('text', 'character varying', 'character');
  if v_n <> 0 then
    raise exception 'the throttle table has % text column(s)', v_n;
  end if;

  select count(*) into v_n
    from public.certificate_lookup_throttle
   where octet_length(value_hash) <> 32;
  if v_n <> 0 then
    raise exception 'the throttle table holds % key(s) that are not 32-byte digests', v_n;
  end if;
  raise notice 'PASS 06 only digests are stored, never the searched value';

  -- The window expires and the same value is answerable again.
  update public.certificate_lookup_throttle
     set window_started_at = now() - interval '11 minutes';
  select count(*) into v_n
    from public.public_certificate_lookup('number', 'SYNTHETIC-CERT-001');
  if v_n <> 1 then
    raise exception 'expected the window to reset and answer again, got % row(s)', v_n;
  end if;
  raise notice 'PASS 07 the window resets after ten minutes';

  -- The throttle does not leak across values.
  select count(*) into v_n
    from public.public_certificate_lookup('number', 'SYNTHETIC-CERT-001');
  if v_n <> 1 then
    raise exception 'a throttled value blocked a different value';
  end if;
  raise notice 'PASS 08 a refused value does not block other values';
end;
$$;

-- Privileges: the counter table is not reachable through the Data API.
do $$
begin
  if has_table_privilege('anon', 'public.certificate_lookup_throttle', 'SELECT')
     or has_table_privilege('anon', 'public.certificate_lookup_throttle', 'INSERT')
     or has_table_privilege('authenticated', 'public.certificate_lookup_throttle', 'SELECT')
     or has_table_privilege('authenticated', 'public.certificate_lookup_throttle', 'UPDATE') then
    raise exception 'the throttle table is reachable by a client role';
  end if;
  if not (select relrowsecurity and relforcerowsecurity
            from pg_class where oid = 'public.certificate_lookup_throttle'::regclass) then
    raise exception 'row level security is not enabled and forced on the throttle table';
  end if;
  raise notice 'PASS 09 the throttle table has no client grants and forced row level security';
end;
$$;

-- The function keeps its reviewed shape.
do $$
declare
  v_cols text;
  v_volatile "char";
begin
  select string_agg(pr.proargnames[idx], ',' order by idx)
    into v_cols
    from pg_proc pr
    join pg_namespace ns on ns.oid = pr.pronamespace
    cross join generate_series(pr.pronargs + 1, pr.pronargs + pr.pronargdefaults + 5) as idx
   where ns.nspname = 'public'
     and pr.proname = 'public_certificate_lookup'
     and pr.pronargs = 2
     and pr.proargnames[idx] is not null;
  if v_cols <> 'certificate_number,student_name,course_name,issued_at,document_url' then
    raise exception 'the lookup output shape changed: %', v_cols;
  end if;

  select provolatile into v_volatile
    from pg_proc pr join pg_namespace ns on ns.oid = pr.pronamespace
   where ns.nspname = 'public' and pr.proname = 'public_certificate_lookup' and pr.pronargs = 2;
  if v_volatile <> 'v' then
    raise exception 'the lookup function is not volatile, so it cannot write the counter';
  end if;

  if not (select prosecdef from pg_proc pr join pg_namespace ns on ns.oid = pr.pronamespace
           where ns.nspname = 'public' and pr.proname = 'public_certificate_lookup' and pr.pronargs = 2) then
    raise exception 'the lookup function is no longer security definer';
  end if;
  raise notice 'PASS 10 the reviewed output shape, definer and volatility are intact';
end;
$$;

rollback;
