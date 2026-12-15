-- ===========================================================================
-- Read-only catalogue verification for a hosted TKA-ERP project.
-- ===========================================================================
-- Run in the Supabase SQL editor (or with psql) after the migrations are
-- applied. It only reads the catalogue and the two gate rows; it changes
-- nothing and returns one row per check.
--
-- Expected result: every row says PASS. A FAIL row names what to look at.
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
    ('public_certificate_lookup', 'p_search_mode text, p_search_value text'),
    ('contact_requests_accepting', '')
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
pgcrypto_public as (
  select (to_regprocedure('public.digest(text,text)') is not null
          and to_regprocedure('public.hmac(bytea,bytea,text)') is not null) as ok
),
service_role_grants as (
  select count(*)::int as n
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relkind = 'r'
     and (has_table_privilege('service_role', c.oid, 'select')
          or has_table_privilege('service_role', c.oid, 'insert')
          or has_table_privilege('service_role', c.oid, 'update')
          or has_table_privilege('service_role', c.oid, 'delete'))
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
         'exactly the two reviewed functions: public_certificate_lookup(text,text) and contact_requests_accepting()'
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
select 'pgcrypto reachable as public.digest / public.hmac',
       case when (select ok from pgcrypto_public) then 'PASS' else 'FAIL' end,
       case when (select ok from pgcrypto_public)
            then 'the certificate lookup and its throttle can compute their digests'
            else 'pgcrypto is not in the public schema: the certificate lookup will error once its gate opens'
       end

union all
select 'service_role holds no table privileges',
       case when (select n from service_role_grants) = 0 then 'PASS' else 'FAIL' end,
       case when (select n from service_role_grants) = 0
            then 'the migrations grant service_role nothing; keep it that way'
            else 'service_role can reach ' || (select n from service_role_grants)::text || ' public tables'
       end

order by 1;
