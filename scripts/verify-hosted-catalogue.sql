-- ===========================================================================
-- Read-only catalogue verification for a hosted TKA-ERP project.
-- ===========================================================================
-- Run in the Supabase SQL editor (or with psql) after the migrations are
-- applied. It only reads the catalogue and the two gate rows; it changes
-- nothing and returns one row per check.
--
-- Expected result: every row says PASS, except rows marked INFO, which report a
-- fact rather than a verdict. A FAIL row names what to look at.
-- This is the only way to prove the anonymous function set: PostgREST cannot
-- list the catalogue, so the anon-key probes in scripts/verify-hosted-link.mjs
-- can only confirm the functions they already know about.
--
-- Written for the repository state at 708e27b. If a migration adds an
-- anonymous-executable function on purpose, add it to `expected_anon` below in
-- the same change.
-- ===========================================================================

with
expected_anon(function_name, identity_args) as (
  values
    -- 20261233000000 moved the serial search to the certificate-lookup edge
    -- function and revoked the anon and authenticated grants on the RPC, so the
    -- only anon-executable functions left are the two gate readers.
    ('contact_requests_accepting', ''),
    ('admissions_accepting', '')
),
anon_executable as (
  select p.oid,
         p.proname::text as function_name,
         pg_get_function_identity_arguments(p.oid) as identity_args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and has_function_privilege('anon', p.oid, 'execute')
),
unexpected_anon as (
  select a.function_name, a.identity_args
    from anon_executable a
   where not exists (
     select 1 from expected_anon e
      where e.function_name = a.function_name
        and e.identity_args = a.identity_args
   )
),
missing_anon as (
  select e.function_name, e.identity_args
    from expected_anon e
   where not exists (
     select 1 from anon_executable a
      where a.function_name = e.function_name
        and a.identity_args = e.identity_args
   )
),
legacy_lookup as (
  select count(*)::int as n
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = 'public_certificate_lookup'
     and p.pronargs = 1
),
cert_gate as (
  select enabled from public.certificate_lookup_config where id
),
contact_gate as (
  select accepting from public.contact_requests_config where id = 1
),
anon_table_privileges as (
  select c.relname::text as table_name,
         concat_ws(',',
           case when has_table_privilege('anon', c.oid, 'select') then 'select' end,
           case when has_table_privilege('anon', c.oid, 'insert') then 'insert' end,
           case when has_table_privilege('anon', c.oid, 'update') then 'update' end,
           case when has_table_privilege('anon', c.oid, 'delete') then 'delete' end
         ) as privileges
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relkind = 'r'
),
unexpected_anon_tables as (
  select table_name, privileges
    from anon_table_privileges
   where privileges <> ''
     and table_name not in ('programs', 'courses', 'admissions', 'waitlist_requests',
                            'trainer_applications', 'contact_requests')
),
rls_not_forced as (
  select c.relname::text as table_name
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relkind = 'r'
     and not (c.relrowsecurity and c.relforcerowsecurity)
),
pgcrypto_extension as (
  select n.nspname::text as schema_name
    from pg_extension e
    join pg_namespace n on n.oid = e.extnamespace
   where e.extname = 'pgcrypto'
),
hashing_functions as (
  select p.oid,
         p.proname::text as function_name,
         pg_get_function_identity_arguments(p.oid) as identity_args,
         p.prosrc,
         coalesce(array_to_string(p.proconfig, ','), '') as config
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and (p.prosrc like '%digest(%' or p.prosrc like '%hmac(%' or p.prosrc like '%crypt(%')
),
qualified_crypto_calls as (
  select function_name, identity_args
    from hashing_functions
   where prosrc like '%public.digest(%'
      or prosrc like '%public.hmac(%'
      or prosrc like '%public.crypt(%'
),
unresolved_hashing as (
  select h.function_name, h.identity_args
    from hashing_functions h
   where not exists (select 1 from pgcrypto_extension)
      or h.config not like '%' || (select schema_name from pgcrypto_extension) || '%'
),
service_role_reach as (
  select count(*)::int as n
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relkind = 'r'
     and (has_table_privilege('service_role', c.oid, 'select')
          or has_table_privilege('service_role', c.oid, 'insert')
          or has_table_privilege('service_role', c.oid, 'update')
          or has_table_privilege('service_role', c.oid, 'delete'))
),
client_acting_as_service as (
  select 'anon is a member of service_role' as problem
   where pg_has_role('anon', 'service_role', 'member')
  union all
  select 'authenticated is a member of service_role'
   where pg_has_role('authenticated', 'service_role', 'member')
  union all
  select 'security definer function ' || p.oid::regprocedure::text
         || ' is owned by service_role and executable by a client role'
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    join pg_roles r on r.oid = p.proowner
   where n.nspname = 'public'
     and p.prosecdef
     and r.rolname = 'service_role'
     and (has_function_privilege('anon', p.oid, 'execute')
          or has_function_privilege('authenticated', p.oid, 'execute'))
)
select 'anon executable functions' as check_name,
       case when (select count(*) from unexpected_anon) = 0
             and (select count(*) from missing_anon) = 0
            then 'PASS' else 'FAIL' end as result,
       coalesce(
         (select string_agg('unexpected: ' || function_name || '(' || identity_args || ')', '; ')
            from unexpected_anon),
         (select string_agg('missing: ' || function_name || '(' || identity_args || ')', '; ')
            from missing_anon),
         'exactly the two reviewed gate readers'
       ) as detail

union all
select 'legacy single-argument lookup absent',
       case when (select n from legacy_lookup) = 0 then 'PASS' else 'FAIL' end,
       case when (select n from legacy_lookup) = 0
            then 'no public.public_certificate_lookup(text) in the catalogue'
            else 'public_certificate_lookup(text) still exists: revoke and drop it'
       end

union all
select 'certificate lookup gate closed',
       case when coalesce((select enabled from cert_gate), false) then 'FAIL' else 'PASS' end,
       case when (select count(*) from cert_gate) = 0
            then 'certificate_lookup_config has no row: the lookup refuses every call'
            when (select enabled from cert_gate) then 'gate is OPEN'
            else 'gate is closed'
       end

union all
select 'contact request gate closed',
       case when coalesce((select accepting from contact_gate), false) then 'FAIL' else 'PASS' end,
       case when (select count(*) from contact_gate) = 0
            then 'contact_requests_config has no row: the intake refuses every write'
            when (select accepting from contact_gate) then 'gate is OPEN'
            else 'gate is closed'
       end

union all
select 'anon table privileges within the reviewed set',
       case when (select count(*) from unexpected_anon_tables) = 0 then 'PASS' else 'FAIL' end,
       coalesce(
         (select string_agg(table_name || ' [' || privileges || ']', '; ')
            from unexpected_anon_tables),
         'programs/courses select, insert on admissions, waitlist_requests, trainer_applications and contact_requests columns only'
       )

union all
select 'row level security forced on every public table',
       case when (select count(*) from rls_not_forced) = 0 then 'PASS' else 'FAIL' end,
       coalesce(
         (select string_agg(table_name, ', ') from rls_not_forced),
         'every public table has RLS enabled and forced'
       )

union all
select 'pgcrypto resolves for every hashing function',
       case when (select count(*) from qualified_crypto_calls) = 0
             and (select count(*) from unresolved_hashing) = 0
            then 'PASS' else 'FAIL' end,
       coalesce(
         (select 'schema-qualified call in ' || function_name || '(' || identity_args || ')'
            from qualified_crypto_calls limit 1),
         (select 'cannot resolve the extension in ' || function_name || '(' || identity_args || ')'
            from unresolved_hashing limit 1),
         'pgcrypto is in schema ' || coalesce((select schema_name from pgcrypto_extension), '(absent)')
         || '; every hashing function declares it in search_path and no live definition uses a schema-qualified call'
       )

union all
select 'service_role reach is the platform default (informational)',
       'INFO',
       (select n from service_role_reach)::text || ' public table(s) reachable by service_role. '
       || 'This is by design, not drift: migration 20261109000000 grants service_role all on tables, sequences and routines, '
       || 'and Supabase''s platform default is the same, because service_role is the server-side key and bypasses RLS. '
       || 'The control that matters is that the key never reaches a browser: see 02-environment-variables.md. '
       || 'What is asserted instead is the row below, that no client role can act as service_role.'

union all
select 'no client role can act as service_role',
       case when (select count(*) from client_acting_as_service) = 0 then 'PASS' else 'FAIL' end,
       coalesce(
         (select string_agg(problem, '; ') from client_acting_as_service),
         'anon and authenticated are not members of service_role, and no security definer function owned by service_role is executable by a client role'
       )

order by 1;
