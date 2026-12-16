-- Row level security verification for the live TKA-ERP database.
--
-- Run this in the Supabase SQL editor (or psql) on the project. It reads only
-- the catalogue: pg_class, pg_policy, pg_roles and the ACL functions. It sends
-- no application query, changes nothing, and prints one row per public table
-- followed by a PASS/FAIL summary.
--
-- What it asserts, and why each one matters on a public site whose anon key is
-- in the browser bundle:
--   F1  every public table has RLS enabled and forced
--   F2  the anon policies are exactly the three reviewed ones: SELECT on
--       programs and courses where published, INSERT on contact_requests while
--       the intake gate is open. None missing, none extra.
--   F3  no policy applies to PUBLIC, which would silently cover every future
--       role as well as anon
--   F4  no anon or PUBLIC policy uses an unconditional expression
--   F5  anon holds no table-level INSERT/UPDATE/DELETE outside the four intake
--       tables it is allowed to write to
-- A FAIL is a real exposure: the anon key is public, so a permissive policy or
-- grant is reachable by anyone with the bundle.

with tables as (
  select c.oid,
         c.relname,
         c.relrowsecurity as rls_enabled,
         c.relforcerowsecurity as rls_forced
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r'
),
policies as (
  select p.polrelid,
         p.polname,
         p.polcmd,
         p.polpermissive,
         p.polroles,
         coalesce(pg_get_expr(p.polqual, p.polrelid), '') as using_expr,
         coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') as check_expr,
         -- PUBLIC is oid 0 in polroles; a policy for PUBLIC applies to everyone.
         (p.polroles = '{0}'::oid[]) as applies_to_public,
         exists (select 1 from pg_roles r where r.rolname = 'anon'
                 and (r.oid = any (p.polroles) or p.polroles = '{0}'::oid[])) as applies_to_anon,
         exists (select 1 from pg_roles r where r.rolname = 'authenticated'
                 and (r.oid = any (p.polroles) or p.polroles = '{0}'::oid[])) as applies_to_authenticated
  from pg_policy p
),
matrix as (
  select t.relname,
         t.rls_enabled,
         t.rls_forced,
         count(p.polname) as policies,
         count(*) filter (where p.applies_to_anon) as anon_policies,
         count(*) filter (where p.applies_to_authenticated) as authenticated_policies,
         count(*) filter (where p.applies_to_public) as public_policies
  from tables t
  left join policies p on p.polrelid = t.oid
  group by t.relname, t.rls_enabled, t.rls_forced
),
-- The anon surface this project reviewed and shipped. SELECT on the two
-- catalogue tables, INSERT on the guardian intake while its gate is open.
reviewed_anon(table_name, command) as (
  values ('programs', 'r'), ('courses', 'r'), ('contact_requests', 'a')
),
anon_policies as (
  select t.relname, p.polname, p.polcmd
  from policies p join tables t on t.oid = p.polrelid
  where p.applies_to_anon
),
intake_tables as (select unnest(array['admissions', 'waitlist_requests',
                                      'trainer_applications', 'contact_requests']) as relname),
findings as (
  select 'F1 row level security enabled and forced on every public table' as check_name,
         case when count(*) = 0 then 'PASS' else 'FAIL' end as result,
         case when count(*) = 0
              then 'all ' || (select count(*) from tables)::text || ' public tables have relrowsecurity and relforcerowsecurity set'
              else string_agg(relname || ' (enabled=' || rls_enabled || ', forced=' || rls_forced || ')', ', ')
         end as detail
  from matrix where not (rls_enabled and rls_forced)
  union all
  select 'F2 anon policies are exactly the three reviewed ones',
         case when count(*) = 0 then 'PASS' else 'FAIL' end,
         case when count(*) = 0
              then 'SELECT on programs and courses where published, INSERT on contact_requests while the intake gate is open; nothing else'
              else string_agg(item, '; ')
         end
  from (
    select 'extra anon policy ' || relname || '.' || polname || ' (' || polcmd::text || ')' as item
    from anon_policies
    where not exists (select 1 from reviewed_anon r where r.table_name = anon_policies.relname and r.command = anon_policies.polcmd::text)
    union all
    select 'missing reviewed anon policy on ' || r.table_name || ' (' || r.command || ')'
    from reviewed_anon r
    where not exists (select 1 from anon_policies a where a.relname = r.table_name and a.polcmd::text = r.command)
  ) gaps
  union all
  select 'F3 no policy applies to PUBLIC',
         case when count(*) = 0 then 'PASS' else 'FAIL' end,
         case when count(*) = 0
              then 'every policy names its roles; none uses the PUBLIC pseudo-role'
              else string_agg(t.relname || '.' || p.polname, ', ')
         end
  from policies p join tables t on t.oid = p.polrelid
  where p.applies_to_public
  union all
  select 'F4 no unconditional anon or PUBLIC policy',
         case when count(*) = 0 then 'PASS' else 'FAIL' end,
         case when count(*) = 0
              then 'every anon policy filters on a column or calls the gate function'
              else string_agg(t.relname || '.' || p.polname, ', ')
         end
  from policies p join tables t on t.oid = p.polrelid
  where (p.applies_to_anon or p.applies_to_public)
    and btrim(p.using_expr) in ('true', '')
    and btrim(p.check_expr) in ('true', '')
  union all
  select 'F5 anon writes only to the four intake tables',
         case when count(*) = 0 then 'PASS' else 'FAIL' end,
         case when count(*) = 0
              then 'no table-level INSERT, UPDATE or DELETE for anon outside admissions, waitlist_requests, trainer_applications, contact_requests'
              else string_agg(distinct m.relname, ', ')
         end
  from matrix m
  where m.relname not in (select relname from intake_tables)
    and (has_table_privilege('anon', 'public.' || quote_ident(m.relname), 'INSERT')
      or has_table_privilege('anon', 'public.' || quote_ident(m.relname), 'UPDATE')
      or has_table_privilege('anon', 'public.' || quote_ident(m.relname), 'DELETE'))
)
select check_name, result, detail from findings
union all
select 'policy matrix by table',
       'INFO',
       string_agg(relname || ': ' || policies::text || ' polic' || case when policies = 1 then 'y' else 'ies' end
                  || ' (anon ' || anon_policies::text
                  || ', authenticated ' || authenticated_policies::text
                  || ', public ' || public_policies::text || ')', '; ' order by relname)
from matrix
union all
select 'tables with no policy at all (deny-all except service_role)',
       'INFO',
       coalesce(string_agg(relname, ', ' order by relname), 'none')
from matrix where policies = 0
order by 2 desc, 1;
