-- ===========================================================================
-- PGCRYPTO RESOLUTION: search_path = public, extensions
-- ===========================================================================
-- Every function here that hashes used to call a schema-qualified digest with
-- search_path = public. On Supabase, pgcrypto normally lives in the extensions
-- schema, so a public-qualified digest would not resolve and a certificate-number lookup
-- would error instead of returning rows. The gate being closed hid it: the
-- function refused before it ever reached the hash.
--
-- This migration makes the resolution layout-independent:
--   * search_path = public, extensions, so pgcrypto is found wherever the
--     platform installs it (public in the local harness, extensions on Supabase);
--   * digest() is called unqualified, so a schema-qualified call can
--     never be the thing that decides whether the lookup works.
--
-- Behaviour is unchanged: same signature, same output shape, same gate, same
-- throttle, same privileges. If Emam later decides to install the extension
-- into public instead, nothing here changes: public is first in the search path
-- and resolves either way.
--
-- The regression is guarded by database/tests/pgcrypto_schema.sql, which fails
-- if a hashing function loses the extensions schema or goes back to a
-- schema-qualified crypto call.
-- ===========================================================================

begin;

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
  c_max_attempts constant integer := 10;
  c_window constant interval := interval '10 minutes';
begin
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
     order by cert.issued_at desc nulls last;
end;
$$;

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
set search_path = public, extensions
volatile
as $$
#variable_conflict use_column
declare
  v_mode text := lower(coalesce(btrim(p_search_mode), ''));
  v_value text := btrim(coalesce(p_search_value, ''));
  v_enabled boolean;
  v_hash bytea;
  v_attempts integer;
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

  if v_value = '' then
    raise exception 'search value required' using errcode = '22023';
  end if;

  if v_mode not in ('number', 'national-id') then
    raise exception 'unsupported search mode' using errcode = '22023';
  end if;

  if v_mode = 'national-id' then
    -- Input shape is still validated here, so a malformed value is answered the
    -- same way in every mode. The match itself is refused: it happens in the
    -- edge function, which alone holds the key. A database setting is exactly
    -- what A11 removed.
    if length(regexp_replace(v_value, '\D', '', 'g')) <> 14 then
      raise exception 'national id must be 14 digits' using errcode = '22023';
    end if;
    raise exception 'national id lookup must go through the trusted path'
      using errcode = '42501';
  end if;

  if length(v_value) > 64 then
    raise exception 'search value too long' using errcode = '22023';
  end if;

  v_hash := digest(v_mode || ':' || v_value, 'sha256');

  delete from public.certificate_lookup_throttle
   where last_attempt_at < now() - interval '1 day';

  insert into public.certificate_lookup_throttle as t
    (value_hash, window_started_at, attempts, last_attempt_at)
  values (v_hash, now(), 1, now())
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
      from public.certificates cert
      join public.profiles p on p.id = cert.student_id
      join public.courses co on co.id = cert.course_id
     where cert.certificate_number = v_value
       and cert.certificate_number is not null
     order by cert.issued_at desc nulls last;
end;
$$;

revoke all on function public.certificate_lookup_by_national_id(text) from public;
revoke all on function public.certificate_lookup_by_national_id(text) from anon, authenticated;
grant execute on function public.certificate_lookup_by_national_id(text) to service_role;

revoke all on function public.public_certificate_lookup(text, text) from public;
grant execute on function public.public_certificate_lookup(text, text) to anon, authenticated;

commit;
