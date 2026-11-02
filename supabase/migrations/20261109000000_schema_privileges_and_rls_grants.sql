-- Migration 20261109000000_schema_privileges_and_rls_grants.sql
-- Wires PostgreSQL schema USAGE and table permissions following Least Privilege.
-- Row Level Security (RLS) is ENABLED and FORCED on all tables.
-- Sensitive tables (payments, audit_events, attendance_records, assessments, etc.)
-- have NO direct write grants for authenticated/anon and require approved RPCs.

-- 1. Schema USAGE
grant usage on schema public to anon, authenticated, service_role;

-- 2. Anon: Public catalog read & public certificate verification RPC
grant select on public.programs to anon;
grant select on public.courses to anon;

-- 3. Authenticated: Read access on catalog/domain tables governed strictly by the 84 RLS policies
grant select on all tables in schema public to authenticated;

-- Revoke any broad write privileges from authenticated and anon
revoke insert, update, delete on all tables in schema public from anon, authenticated;

-- 4. Strictly restricted self-service INSERT / UPDATE grants (governed by write RLS policies)
grant insert on public.admissions to anon, authenticated;
grant insert on public.waitlist_requests to anon, authenticated;
grant insert on public.trainer_applications to anon, authenticated;
grant update (preferred_locale) on public.profiles to authenticated;

-- Sequence usage for insertable tables
grant usage, select on all sequences in schema public to authenticated;

-- 5. Service role permissions for server-side maintenance / Edge Functions
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant all on all routines in schema public to service_role;

-- 6. Helper and RPC functions execute grants
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_supervisor() to authenticated;
grant execute on function public.is_trainer() to authenticated;
grant execute on function public.is_guardian() to authenticated;
grant execute on function public.has_grant(uuid, text, text, uuid) to authenticated;
grant execute on function public.approve_admission(uuid, text, text) to authenticated;
grant execute on function public.approve_attendance(uuid) to authenticated;
grant execute on function public.record_payment(uuid, bigint, text, text, text, uuid) to authenticated;
grant execute on function public.public_certificate_lookup(text) to anon, authenticated;

-- 7. Default privileges remain default-deny (no implicit grants on future objects)
