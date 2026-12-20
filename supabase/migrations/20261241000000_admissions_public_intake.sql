-- ===========================================================================
-- PUBLIC ADMISSIONS INTAKE: the per-source counter in front of the register
-- ===========================================================================
-- Approved registration plan rev 7 (2026-12-20), patch 1b. The form became
-- public on 20 December (owner decision D5): no account, no sign-in before
-- submitting. With no account there is nothing to count attempts against, so the
-- limit moves to the source of the request, the same way the placement test and
-- the contact intake already do it.
--
-- Why a table and a function rather than a policy: PostgREST never passes a
-- client address to a row policy, so the counter is the one control a policy
-- cannot express. The edge function hashes the first hop of x-forwarded-for and
-- calls this function; the counter holds the hash, never the address.
--
-- What this migration does NOT do: it opens no gate (accepting stays false), it
-- adds no policy, and it grants nothing to a client role.
--
-- Idempotent: every statement is guarded or uses "if not exists" semantics.
-- ===========================================================================

begin;

create table if not exists public.admissions_source_throttle (
  source_hash bytea primary key,
  window_started_at timestamptz not null default now(),
  attempts integer not null default 0 check (attempts >= 0),
  last_attempt_at timestamptz not null default now()
);

comment on table public.admissions_source_throttle is
  'One row per hashed source address. A counter only: the address itself is never stored, and the row is pruned after a day of silence.';

create index if not exists admissions_source_throttle_last_attempt_idx
  on public.admissions_source_throttle (last_attempt_at);

alter table public.admissions_source_throttle enable row level security;
alter table public.admissions_source_throttle force row level security;

revoke all on table public.admissions_source_throttle from anon, authenticated;

-- One family may correct a form a few times; a script may not. Eight in an hour
-- covers a family that mistypes the date of birth twice and comes back after
-- lunch, and still stops a loop.
create or replace function public.admissions_source_hit(p_source_hash text)
returns integer
language plpgsql
security definer
set search_path = public
volatile
as $$
declare
  v_hash bytea := decode(p_source_hash, 'hex');
  v_attempts integer;
  c_window constant interval := interval '1 hour';
begin
  if v_hash is null or octet_length(v_hash) <> 32 then
    raise exception 'invalid source key' using errcode = '22023';
  end if;

  delete from public.admissions_source_throttle
   where last_attempt_at < now() - interval '1 day';

  insert into public.admissions_source_throttle as t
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

revoke all on function public.admissions_source_hit(text) from public;
revoke all on function public.admissions_source_hit(text) from anon, authenticated;
grant execute on function public.admissions_source_hit(text) to service_role;
grant all on table public.admissions_source_throttle to service_role;

commit;
