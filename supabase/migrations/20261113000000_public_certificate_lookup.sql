-- ===========================================================================
-- PUBLIC CERTIFICATE LOOKUP (PUB-04 / D-51 / ADR-008)
-- ===========================================================================
-- `20261109000000_schema_privileges_and_rls_grants.sql` already granted
-- EXECUTE on public.public_certificate_lookup(text) to anon/authenticated,
-- but no migration ever created that function. The grant therefore referenced
-- a missing routine and the public verification page answered 404 from
-- PostgREST ("Could not find the function ... in the schema cache").
--
-- This migration defines the narrow, output-limited function the product spec
-- describes:
--   * inputs:  a certificate number OR a national ID, never both mixed.
--   * output:  PUB-04 fields only (student name, course, number, issue date,
--              document link). No profile, contact, guardian, payment or
--              enrollment data.
--   * national IDs are matched through the keyed lookup HMAC, never by
--     plaintext, and the full value is never returned to the caller.
--   * the function is SECURITY DEFINER so RLS on `certificates` (which grants
--     no anon access at all) keeps holding for direct table access.
--
-- E11 GATE (owner decision OWNER-2026-11-01-04): certificates are the LAST
-- functional unit. The function therefore ships INERT until an operator
-- records the rollout gate below; until then every call raises and no
-- certificate data leaves the database. Flip the gate only when E1–E10 are
-- closed and the issuance path (student+course numbering, Google integration)
-- has been reviewed and approved.
-- ===========================================================================

begin;

-- Rollout gate. Deliberately a single auditable row; absence or 'false'
-- means the lookup stays closed.
create table if not exists public.certificate_lookup_config (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  enabled_at timestamptz,
  enabled_by uuid references auth.users(id) on delete restrict,
  updated_at timestamptz not null default now()
);

insert into public.certificate_lookup_config (id, enabled)
values (true, false)
on conflict (id) do nothing;

alter table public.certificate_lookup_config enable row level security;
alter table public.certificate_lookup_config force row level security;

-- No policies at all: nobody reads this table through the Data API.
revoke all on table public.certificate_lookup_config from anon, authenticated;

create or replace function public.public_certificate_lookup(
  p_search_mode text,
  p_search_value text
) returns table (
  certificate_number text,
  student_name text,
  course_name text,
  issued_at timestamptz,
  document_url text
)
language plpgsql
security definer
set search_path = public
stable
as $$
#variable_conflict use_column
declare
  v_mode text := lower(coalesce(btrim(p_search_mode), ''));
  v_value text := btrim(coalesce(p_search_value, ''));
  v_digits text := regexp_replace(coalesce(p_search_value, ''), '\D', '', 'g');
  v_enabled boolean;
  v_hmac bytea;
begin
  select c.enabled into v_enabled
    from public.certificate_lookup_config c
    where c.id;
  if v_enabled is distinct from true then
    raise exception 'public certificate lookup is not enabled'
      using errcode = '42501';
  end if;

  if v_value = '' then
    raise exception 'search value required' using errcode = '22023';
  end if;

  if v_mode = 'number' then
    if length(v_value) > 64 then
      raise exception 'search value too long' using errcode = '22023';
    end if;

    return query
      select cert.certificate_number,
             p.display_name,
             co.title,
             cert.issued_at,
             cert.document_url
        from public.certificates cert
        join public.profiles p on p.id = cert.student_id
        join public.courses co on co.id = cert.course_id
       where cert.certificate_number = v_value
         and cert.certificate_number is not null
       order by cert.issued_at desc nulls last;

    return;
  end if;

  if v_mode = 'national-id' then
    if length(v_digits) <> 14 then
      raise exception 'national id must be 14 digits' using errcode = '22023';
    end if;

    -- The keyed lookup index is the only reversible-free handle; a missing key
    -- fails closed instead of falling back to a plaintext comparison.
    begin
      v_hmac := public.hmac(v_digits::bytea, current_setting('app.national_id_lookup_key')::bytea, 'sha256');
    exception when others then
      raise exception 'national id lookup is not configured'
        using errcode = '42501';
    end;

    return query
      select cert.certificate_number,
             p.display_name,
             co.title,
             cert.issued_at,
             cert.document_url
        from public.student_private_data spd
        join public.certificates cert on cert.student_id = spd.student_id
        join public.profiles p on p.id = cert.student_id
        join public.courses co on co.id = cert.course_id
       where spd.national_id_lookup_hmac = v_hmac
         and cert.certificate_number is not null
       order by cert.issued_at desc nulls last;

    return;
  end if;

  raise exception 'unsupported search mode' using errcode = '22023';
end;
$$;

revoke all on function public.public_certificate_lookup(text, text) from public;
grant execute on function public.public_certificate_lookup(text, text) to anon, authenticated;

-- The earlier grant targeted the single-argument signature that never existed.
-- Drop any stale signature so only the reviewed one remains callable.
-- OWNER DECISION (Nov 06, 2026): certificate numbers are assigned automatically
-- by Google Sheets, so this migration does not create local numbering. The
-- legacy single-argument lookup expires with the project because it has no
-- gate, no rate limit and no national-ID support.
do $$
begin
  if exists (
    select 1 from pg_proc pr
      join pg_namespace ns on ns.oid = pr.pronamespace
     where ns.nspname = 'public'
       and pr.proname = 'public_certificate_lookup'
       and pr.pronargs = 1
  ) then
    revoke all on function public.public_certificate_lookup(text) from anon, authenticated;
    drop function public.public_certificate_lookup(text);
  end if;
end;
$$;

commit;
