-- Migration 20261109000000_schema_privileges_and_rls_grants.sql
-- Wires PostgreSQL schema USAGE and table permissions to anon and authenticated.
-- Row Level Security (RLS) is ENABLED and FORCED on all tables;
-- table-level GRANTs allow PostgreSQL to delegate filtering to the 84 RLS policies.

-- 1. Schema USAGE
grant usage on schema public to anon, authenticated, service_role;

-- 2. Anon: Public catalog read & public certificate verification RPC
grant select on public.programs to anon;
grant select on public.courses to anon;

-- 3. Authenticated: Table permissions filtered strictly by RLS policies
grant select on all tables in schema public to authenticated;
grant insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Service role permissions for server-side maintenance / Edge Functions
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant all on all routines in schema public to service_role;

-- 4. Helper and RPC functions execute grants
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_supervisor() to authenticated;
grant execute on function public.is_trainer() to authenticated;
grant execute on function public.is_guardian() to authenticated;
grant execute on function public.has_grant(uuid, text, text, uuid) to authenticated;
grant execute on function public.approve_admission(uuid, text, text) to authenticated;
grant execute on function public.approve_attendance(uuid) to authenticated;
grant execute on function public.record_payment(uuid, bigint, text, text, text, uuid) to authenticated;
grant execute on function public.public_certificate_lookup(text) to anon, authenticated;

-- 5. Future tables created by migration owner
alter default privileges in schema public grant usage, select on sequences to authenticated, service_role;
alter default privileges in schema public grant execute on functions to authenticated, service_role;
