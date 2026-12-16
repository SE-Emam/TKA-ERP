-- ===========================================================================
-- LEGACY CERTIFICATES (owner-approved 2026-12-16, Rodaina's audit of the sheet)
-- ===========================================================================
-- The academy's paper-era certificates live in a sheet: 123 certificates across
-- 55 students, serials 400102-400225 with 400194 void. Importing them into
-- public.certificates is impossible without inventing auth users, profiles and
-- evaluations, so they get their own table and the public lookups read both.
--
-- What this migration does:
--   1. public.legacy_certificates — serial as the primary key, the printed name,
--      the course name, the issue month, the document link and a keyed national
--      ID index. No plaintext national ID, ever.
--   2. RLS is enabled AND forced, with no policies at all, and every client role
--      is revoked. Nobody reaches this table through the Data API; only the
--      SECURITY DEFINER functions below can read it.
--   3. document_url is https only, enforced by a check constraint, and the page
--      still runs every value through safeDocumentUrl().
--   4. public.certificate_lookup_by_national_id(text) now checks
--      certificate_lookup_config.enabled before it does anything. It did not
--      before: the rollout gate was only on the public RPC, so the trusted
--      national-ID path answered with the gate closed. It also unions the
--      legacy rows through their national_id_hmac.
--   5. public.certificate_lookup_by_serial(text) — the serial path, granted to
--      service_role only. It accepts the serial alone (400213) and the serial
--      plus MK (400213BT), unions legacy and modern rows, keeps the per-value
--      throttle, and returns the same five PUB-04 fields.
--   6. public.public_certificate_lookup(text, text) loses its anon and
--      authenticated grants. Serial search now goes through the certificate
--      lookup edge function, which is the only place a per-source limit can
--      exist (PostgREST cannot pass a client address to a function). Without
--      that, serial enumeration is limited only by the per-value counter, which
--      an attacker defeats by varying the value.
--
-- NOT in this migration, because it is data and it is hers:
--   * the HMAC import with the same key the edge function holds;
--   * the course name correction ("MIT Scratch", not "Scrath") in the sheet;
--   * flipping certificate_lookup_config.enabled to true after testing 400213
--     and 400194.
--
-- issued_month is a date whose day is not meaningful (the sheet carries a
-- month). 'YYYY-MM' casts to the first of that month. Anything unparseable
-- leaves the column null and the page shows no issue date rather than a guess.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. The legacy table.
-- ---------------------------------------------------------------------------
create table if not exists public.legacy_certificates (
  serial text primary key,
  mk text,
  printed_name text not null,
  course_name text not null,
  issued_month date,
  document_url text,
  national_id_hmac bytea,
  imported_at timestamptz not null default now(),
  constraint legacy_certificates_serial_shape check (serial ~ '^[0-9]{4,10}$'),
  constraint legacy_certificates_mk_shape check (mk is null or mk ~ '^[A-Z]{1,6}$'),
  constraint legacy_certificates_printed_name_present check (btrim(printed_name) <> ''),
  constraint legacy_certificates_course_name_present check (btrim(course_name) <> ''),
  -- Same width as student_private_data.national_id_lookup_hmac: HMAC-SHA256.
  constraint legacy_certificates_hmac_length
    check (national_id_hmac is null or octet_length(national_id_hmac) = 32),
  -- Document links may be public Drive links; they are still https only.
  constraint legacy_certificates_document_https
    check (document_url is null or document_url ~ '^https://')
);

comment on table public.legacy_certificates is
  'Certificates issued before the database existed, imported from the academy sheet. Read only through the certificate lookup functions.';
comment on column public.legacy_certificates.mk is
  'The MK code printed on the certificate. A serial plus MK is also accepted as a search value.';
comment on column public.legacy_certificates.national_id_hmac is
  'Keyed HMAC-SHA256 of the national ID, computed by the importer with the edge function key. No plaintext is stored.';

create index if not exists legacy_certificates_national_id_hmac_idx
  on public.legacy_certificates (national_id_hmac)
  where national_id_hmac is not null;

alter table public.legacy_certificates enable row level security;
alter table public.legacy_certificates force row level security;
-- No policies, and no client grant: the Data API cannot see this table at all.
revoke all on table public.legacy_certificates from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. National-ID path: gate first, then legacy rows.
-- ---------------------------------------------------------------------------
create or replace function public.certificate_lookup_by_national_id(p_hmac text)
returns table (
  certificate_number text,
  student_name text,
  course_name text,
  issued_at timestamptz,
  document_url text
)
language plpgsql
security definer
set search_path = public, extensions
volatile
as $$
declare
  v_hmac bytea := decode(p_hmac, 'hex');
  v_value_hash bytea;
  v_attempts integer;
  v_enabled boolean;
  c_max_attempts constant integer := 10;
  c_window constant interval := interval '10 minutes';
begin
  -- Rollout gate. Before this migration the trusted path never read it, so a
  -- national ID could be matched while the public lookup was still closed.
  select c.enabled into v_enabled
    from public.certificate_lookup_config c
    where c.id;
  if v_enabled is distinct from true then
    raise exception 'public certificate lookup is not enabled'
      using errcode = '42501';
  end if;

  if v_hmac is null or octet_length(v_hmac) <> 32 then
    raise exception 'invalid lookup key' using errcode = '22023';
  end if;

  -- Per-value throttle on the HMAC itself, reusing the G1 counter table. The
  -- HMAC is already a keyed digest, so the counter stores a digest of a digest.
  v_value_hash := digest('national-id:' || encode(v_hmac, 'hex'), 'sha256');

  delete from public.certificate_lookup_throttle
   where last_attempt_at < now() - interval '1 day';

  insert into public.certificate_lookup_throttle as t
    (value_hash, window_started_at, attempts, last_attempt_at)
  values (v_value_hash, now(), 1, now())
  on conflict (value_hash) do update
     set attempts = case
                      when t.window_started_at <= now() - c_window then 1
                      else t.attempts + 1
                    end,
         window_started_at = case
                               when t.window_started_at <= now() - c_window then now()
                               else t.window_started_at
                             end,
         last_attempt_at = now()
  returning t.attempts into v_attempts;

  if v_attempts > c_max_attempts then
    raise exception 'too many verification attempts for this value; try again later'
      using errcode = '54000';
  end if;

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
    union all
    select lc.serial,
           lc.printed_name,
           lc.course_name,
           lc.issued_month::timestamptz,
           lc.document_url
      from public.legacy_certificates lc
     where lc.national_id_hmac = v_hmac
    -- Positional: a UNION output takes its column names from the first branch,
    -- so the fourth column is the issue date in both.
    order by 4 desc nulls last;
end;
$$;

revoke all on function public.certificate_lookup_by_national_id(text) from public;
revoke all on function public.certificate_lookup_by_national_id(text) from anon, authenticated;
grant execute on function public.certificate_lookup_by_national_id(text) to service_role;

-- ---------------------------------------------------------------------------
-- 3. Serial path: legacy and modern rows, service_role only.
-- ---------------------------------------------------------------------------
create or replace function public.certificate_lookup_by_serial(p_serial text)
returns table (
  certificate_number text,
  student_name text,
  course_name text,
  issued_at timestamptz,
  document_url text
)
language plpgsql
security definer
set search_path = public, extensions
volatile
as $$
declare
  v_serial text := upper(regexp_replace(btrim(coalesce(p_serial, '')), '\s', '', 'g'));
  v_value_hash bytea;
  v_attempts integer;
  v_enabled boolean;
  c_max_attempts constant integer := 10;
  c_window constant interval := interval '10 minutes';
begin
  select c.enabled into v_enabled
    from public.certificate_lookup_config c
    where c.id;
  if v_enabled is distinct from true then
    raise exception 'public certificate lookup is not enabled'
      using errcode = '42501';
  end if;

  -- Serial alone (400213) or serial plus MK (400213BT). Nothing else, so a
  -- malformed value is refused before it costs a lookup.
  if v_serial !~ '^[0-9]{4,10}[A-Z]{0,6}$' then
    raise exception 'invalid certificate serial' using errcode = '22023';
  end if;

  v_value_hash := digest('serial:' || v_serial, 'sha256');

  delete from public.certificate_lookup_throttle
   where last_attempt_at < now() - interval '1 day';

  insert into public.certificate_lookup_throttle as t
    (value_hash, window_started_at, attempts, last_attempt_at)
  values (v_value_hash, now(), 1, now())
  on conflict (value_hash) do update
     set attempts = case
                      when t.window_started_at <= now() - c_window then 1
                      else t.attempts + 1
                    end,
         window_started_at = case
                               when t.window_started_at <= now() - c_window then now()
                               else t.window_started_at
                             end,
         last_attempt_at = now()
  returning t.attempts into v_attempts;

  if v_attempts > c_max_attempts then
    raise exception 'too many verification attempts for this value; try again later'
      using errcode = '54000';
  end if;

  return query
    select lc.serial,
           lc.printed_name,
           lc.course_name,
           lc.issued_month::timestamptz as issued_at,
           lc.document_url
      from public.legacy_certificates lc
     where lc.serial = v_serial
        or (lc.mk is not null and lc.serial || lc.mk = v_serial)
    union all
    select cert.certificate_number,
           p.display_name,
           co.title,
           cert.issued_at,
           cert.document_url
      from public.certificates cert
      join public.profiles p on p.id = cert.student_id
      join public.courses co on co.id = cert.course_id
     where cert.certificate_number = v_serial
       and cert.certificate_number is not null
    -- Positional: see the note in certificate_lookup_by_national_id.
    order by 4 desc nulls last;
end;
$$;

revoke all on function public.certificate_lookup_by_serial(text) from public;
revoke all on function public.certificate_lookup_by_serial(text) from anon, authenticated;
grant execute on function public.certificate_lookup_by_serial(text) to service_role;

-- ---------------------------------------------------------------------------
-- 4. The public RPC stops being a public path.
-- ---------------------------------------------------------------------------
-- Serial search from the browser is what made serial enumeration cheap: the
-- only counter was per value, so varying the value reset it. The edge function
-- (supabase/functions/certificate-lookup) now carries both paths and applies a
-- per-source limit on top. The RPC stays for operators, with no client grant.
revoke all on function public.public_certificate_lookup(text, text) from public;
revoke all on function public.public_certificate_lookup(text, text) from anon, authenticated;
grant execute on function public.public_certificate_lookup(text, text) to service_role;

commit;
