-- ===========================================================================
-- NATIONAL ID: THE TRUSTED PATH (finding A11, option A)
-- ===========================================================================
-- The edge function is the only place a national ID is turned into the two
-- things the database stores: a keyed lookup index (HMAC-SHA256) and a sealed
-- ciphertext (AES-256-GCM). The keys live only in the edge function environment.
--
-- What changes here:
--   1. public.certificate_lookup_by_national_id(text) — the read path. It takes
--      ONLY the HMAC, never a national ID, and is granted to service_role only,
--      so no client role can call it and no plaintext reaches the database.
--   2. public.upsert_student_private_data(...) — the narrow write the edge
--      function performs after it has sealed and indexed the value.
--   3. public.certificate_lookup_source_hit(text) — the per-source counter the
--      edge function uses for its own rate limit. PostgREST cannot pass a
--      client address to a database function, so per-source limiting has to
--      live where the address exists: the function. This table is how it
--      survives across function isolates.
--   4. public.public_certificate_lookup(text, text) no longer reads
--      app.national_id_lookup_key and no longer answers national-id searches:
--      that mode now refuses and points at the trusted path. Certificate-number
--      search is unchanged.
--
-- Depends on 20261226000000 (certificate_lookup_throttle): the per-value
-- counter is reused for HMAC lookups.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Per-source counter for the trusted read path.
-- ---------------------------------------------------------------------------
create table if not exists public.certificate_lookup_source_throttle (
  source_hash bytea primary key,
  window_started_at timestamptz not null default now(),
  attempts integer not null default 0 check (attempts >= 0),
  last_attempt_at timestamptz not null default now()
);

create index if not exists certificate_lookup_source_throttle_last_attempt_idx
  on public.certificate_lookup_source_throttle (last_attempt_at);

alter table public.certificate_lookup_source_throttle enable row level security;
alter table public.certificate_lookup_source_throttle force row level security;
revoke all on table public.certificate_lookup_source_throttle from anon, authenticated;

create or replace function public.certificate_lookup_source_hit(p_source_hash text)
returns integer
language plpgsql
security definer
set search_path = public
volatile
as $$
declare
  v_hash bytea := decode(p_source_hash, 'hex');
  v_attempts integer;
  c_window constant interval := interval '10 minutes';
begin
  if v_hash is null or octet_length(v_hash) <> 32 then
    raise exception 'invalid source key' using errcode = '22023';
  end if;

  delete from public.certificate_lookup_source_throttle
   where last_attempt_at < now() - interval '1 day';

  insert into public.certificate_lookup_source_throttle as t
    (source_hash, window_started_at, attempts, last_attempt_at)
  values (v_hash, now(), 1, now())
  on conflict (source_hash) do update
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

  return v_attempts;
end;
$$;

revoke all on function public.certificate_lookup_source_hit(text) from public;
revoke all on function public.certificate_lookup_source_hit(text) from anon, authenticated;
grant execute on function public.certificate_lookup_source_hit(text) to service_role;

-- ---------------------------------------------------------------------------
-- 2. Read path: HMAC in, PUB-04 rows out. service_role only.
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
set search_path = public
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
  v_value_hash := public.digest('national-id:' || encode(v_hmac, 'hex'), 'sha256');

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

revoke all on function public.certificate_lookup_by_national_id(text) from public;
revoke all on function public.certificate_lookup_by_national_id(text) from anon, authenticated;
grant execute on function public.certificate_lookup_by_national_id(text) to service_role;

-- ---------------------------------------------------------------------------
-- 3. Write path: sealed ciphertext and HMAC in. service_role only.
-- ---------------------------------------------------------------------------
create or replace function public.upsert_student_private_data(
  p_student_id uuid,
  p_national_id_ciphertext text,
  p_national_id_lookup_hmac text,
  p_date_of_birth date
) returns void
language plpgsql
security definer
set search_path = public
volatile
as $$
declare
  v_cipher bytea := decode(p_national_id_ciphertext, 'hex');
  v_hmac bytea := decode(p_national_id_lookup_hmac, 'hex');
begin
  if p_student_id is null then
    raise exception 'student id required' using errcode = '22023';
  end if;
  if v_cipher is null or octet_length(v_cipher) < 29 then
    raise exception 'sealed value is too short' using errcode = '22023';
  end if;
  if v_hmac is null or octet_length(v_hmac) <> 32 then
    raise exception 'lookup index must be 32 bytes' using errcode = '22023';
  end if;
  if p_date_of_birth is null then
    raise exception 'date of birth required' using errcode = '22023';
  end if;

  insert into public.student_private_data
    (student_id, national_id_ciphertext, national_id_lookup_hmac, date_of_birth)
  values (p_student_id, v_cipher, v_hmac, p_date_of_birth)
  on conflict (student_id) do update
     set national_id_ciphertext = excluded.national_id_ciphertext,
         national_id_lookup_hmac = excluded.national_id_lookup_hmac,
         date_of_birth = excluded.date_of_birth,
         updated_at = now();
end;
$$;

revoke all on function public.upsert_student_private_data(uuid, text, text, date) from public;
revoke all on function public.upsert_student_private_data(uuid, text, text, date) from anon, authenticated;
grant execute on function public.upsert_student_private_data(uuid, text, text, date) to service_role;

-- ---------------------------------------------------------------------------
-- 4. The public RPC keeps certificate-number search and drops the keyed mode.
-- ---------------------------------------------------------------------------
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

  v_hash := public.digest(v_mode || ':' || v_value, 'sha256');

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

revoke all on function public.public_certificate_lookup(text, text) from public;
grant execute on function public.public_certificate_lookup(text, text) to anon, authenticated;

commit;
