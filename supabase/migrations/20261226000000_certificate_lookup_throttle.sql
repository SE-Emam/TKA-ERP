-- ===========================================================================
-- PUBLIC CERTIFICATE LOOKUP — PER-VALUE ATTEMPT THROTTLE (G1)
-- ===========================================================================
-- What this adds and what it does not.
--
-- It adds: a bounded number of attempts on ONE searched value inside a fixed
-- window, with a generic refusal that says nothing about whether the value
-- exists. The searched value itself is never stored; only a SHA-256 digest of
-- mode + value, and only for as long as the window lasts (rows older than one
-- day are pruned).
--
-- It does NOT add per-source (per-address) throttling. PostgREST does not pass
-- the client address to a database function, so a database-side control cannot
-- see who is asking. Per-source limits need the host (Vercel or Cloudflare) or
-- a Supabase Edge Function in front of this RPC. That is a deployment decision,
-- not a patch. Until then an attacker who varies the value is limited only by
-- the entropy of the value and by how fast they can issue requests.
--
-- The function becomes VOLATILE because it now writes the attempt counter.
-- Its signature, output shape, rollout gate and authorisation are unchanged.
-- ===========================================================================

begin;

-- Attempt counters. One row per hashed value; no plaintext, no personal data.
create table if not exists public.certificate_lookup_throttle (
  value_hash bytea primary key,
  window_started_at timestamptz not null default now(),
  attempts integer not null default 0 check (attempts >= 0),
  last_attempt_at timestamptz not null default now()
);

create index if not exists certificate_lookup_throttle_last_attempt_idx
  on public.certificate_lookup_throttle (last_attempt_at);

alter table public.certificate_lookup_throttle enable row level security;
alter table public.certificate_lookup_throttle force row level security;
-- No policies: nobody reads or writes this table through the Data API. The
-- lookup function reaches it as its owner, like the gate table.
revoke all on table public.certificate_lookup_throttle from anon, authenticated;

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
  v_digits text := regexp_replace(coalesce(p_search_value, ''), '\D', '', 'g');
  v_enabled boolean;
  v_hmac bytea;
  v_hash bytea;
  v_attempts integer;
  -- Per-value policy: at most 10 attempts on the same value per 10 minutes.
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

  if v_mode = 'number' then
    if length(v_value) > 64 then
      raise exception 'search value too long' using errcode = '22023';
    end if;
  elsif v_mode = 'national-id' then
    if length(v_digits) <> 14 then
      raise exception 'national id must be 14 digits' using errcode = '22023';
    end if;
  else
    raise exception 'unsupported search mode' using errcode = '22023';
  end if;

  -- Throttle. Counted per hashed value, before any lookup, so a refusal is
  -- identical whether the value exists or not.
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

  if v_mode = 'number' then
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

  -- national-id mode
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
end;
$$;

revoke all on function public.public_certificate_lookup(text, text) from public;
grant execute on function public.public_certificate_lookup(text, text) to anon, authenticated;

commit;
