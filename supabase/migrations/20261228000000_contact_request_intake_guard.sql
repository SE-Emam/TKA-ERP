-- ===========================================================================
-- GUARDIAN CONTACT INTAKE: PER-SOURCE COUNTER FOR THE WRITE PATH
-- ===========================================================================
-- The intake ships closed and stays closed: nothing here opens it, and the
-- insert policy still requires public.contact_requests_accepting().
--
-- What this adds is the one control a row-level policy cannot express: a
-- per-source counter for the edge function in front of the insert. PostgREST
-- never passes a client address to a policy, so the limit has to live where the
-- address exists. The counter stores only a SHA-256 digest of the source, never
-- the address itself, and only for as long as the window lasts.
--
-- Depends on 20261227000000 only for the shared shape of a counter table; the
-- table and function here are independent of the certificate lookup.
-- ===========================================================================

begin;

create table if not exists public.contact_request_source_throttle (
  source_hash bytea primary key,
  window_started_at timestamptz not null default now(),
  attempts integer not null default 0 check (attempts >= 0),
  last_attempt_at timestamptz not null default now()
);

create index if not exists contact_request_source_throttle_last_attempt_idx
  on public.contact_request_source_throttle (last_attempt_at);

alter table public.contact_request_source_throttle enable row level security;
alter table public.contact_request_source_throttle force row level security;
revoke all on table public.contact_request_source_throttle from anon, authenticated;

create or replace function public.contact_request_source_hit(p_source_hash text)
returns integer
language plpgsql
security definer
set search_path = public
volatile
as $$
declare
  v_hash bytea := decode(p_source_hash, 'hex');
  v_attempts integer;
  -- One family may need to retry a couple of times; a script may not.
  c_window constant interval := interval '1 hour';
begin
  if v_hash is null or octet_length(v_hash) <> 32 then
    raise exception 'invalid source key' using errcode = '22023';
  end if;

  delete from public.contact_request_source_throttle
   where last_attempt_at < now() - interval '1 day';

  insert into public.contact_request_source_throttle as t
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

revoke all on function public.contact_request_source_hit(text) from public;
revoke all on function public.contact_request_source_hit(text) from anon, authenticated;
grant execute on function public.contact_request_source_hit(text) to service_role;

commit;
