-- pgcrypto resolution (finish pass): every hashing function must resolve the
-- extension wherever the platform installs it, and no function may depend on a
-- schema-qualified public.digest. Rolls back.
begin;

-- Resolve pgcrypto wherever the platform installs it (public locally, extensions
-- on Supabase); the functions under test set the same search path themselves.
set local search_path = public, extensions;

do $$
declare
  v_bad text;
  v_ext text;
  v_n integer;
begin
  select n.nspname into v_ext
    from pg_extension e join pg_namespace n on n.oid = e.extnamespace
   where e.extname = 'pgcrypto';
  raise notice 'INFO pgcrypto lives in schema: %', coalesce(v_ext, '(absent)');

  -- 1. Every function that hashes declares both schemas.
  select string_agg(p.oid::regprocedure::text, ', ') into v_bad
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and (p.prosrc like '%digest(%' or p.prosrc like '%hmac(%' or p.prosrc like '%crypt(%')
     and coalesce(array_to_string(p.proconfig, ','), '') not like '%search_path=public, extensions%';
  if v_bad is not null then
    raise exception 'hashing functions without the extensions search path: %', v_bad;
  end if;
  raise notice 'PASS 01 every hashing function resolves public and extensions';

  -- 2. No schema-qualified crypto call anywhere in the public schema.
  select string_agg(p.oid::regprocedure::text, ', ') into v_bad
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and (p.prosrc like '%public.digest(%' or p.prosrc like '%public.hmac(%');
  if v_bad is not null then
    raise exception 'schema-qualified crypto call in: %', v_bad;
  end if;
  raise notice 'PASS 02 no function calls public.digest or public.hmac';

  -- 3. The number lookup still answers, which proves the hash resolves at runtime.
  update public.certificate_lookup_config set enabled = true, enabled_at = now() where id = true;
  select count(*) into v_n from public.public_certificate_lookup('number', 'SYNTHETIC-CERT-001');
  if v_n <> 1 then
    raise exception 'the certificate-number lookup returned % row(s)', v_n;
  end if;
  raise notice 'PASS 03 the certificate-number lookup still hashes and answers';

  -- 4. The keyed lookup still computes its digest and answers zero rows for an
  --    unrelated key, without an error.
  select count(*) into v_n
    from public.certificate_lookup_by_national_id(encode(digest('synthetic-unrelated-key', 'sha256'), 'hex'));
  if v_n <> 0 then
    raise exception 'an unrelated key returned % row(s)', v_n;
  end if;
  raise notice 'PASS 04 the keyed lookup still hashes and answers';
end;
$$;

rollback;
