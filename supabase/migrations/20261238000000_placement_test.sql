-- ===========================================================================
-- ENGLISH PLACEMENT TEST (owner-approved 2026-12-18)
-- ===========================================================================
-- A free, public placement test for Tech English (ages 7-18) with a printable
-- certificate and a course-registration hand-off. This migration adds storage
-- only; it opens nothing and publishes nothing.
--
-- Design notes:
--   * Anonymous visitors hold no privilege on any of these tables. The edge
--     function `placement-test` is the only writer, and it derives every row from
--     a validated request, so there is no client-reachable write path at all.
--     Staff work through the admin policies below, so authenticated holds only
--     the select grants the queue reads and the one column update it writes.
--   * PII is a child's full name plus a guardian phone and an email. It follows
--     the contact-request precedent (plain columns, no client grants, consent
--     required, per-source throttle), because a marketing lead that staff must
--     phone cannot be ciphertext in this schema.
--   * A placement certificate is NOT an academic certificate: it needs no
--     enrollment, no assessment and no national ID, so it has its own table and
--     its own print page. public.certificates is untouched.
--   * The per-source counter is the one control a row policy cannot express, for
--     the same reason as the contact intake: PostgREST never passes a client
--     address to a policy.
--
-- Idempotent: every statement is guarded or uses "if not exists" semantics.
-- ===========================================================================

begin;

create table if not exists public.placement_attempts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  full_name text not null,
  phone text not null,
  email text not null,
  age integer not null,
  age_band text not null,
  pool text not null,
  locale text not null default 'ar',
  consent_given boolean not null default false,
  status text not null default 'in_progress',
  plan jsonb not null default '[]'::jsonb,
  position integer not null default 0,
  escalated boolean not null default false,
  score_percent numeric(5, 1),
  achieved_band text,
  start_level smallint,
  certificate_eligible boolean not null default false,
  registration_offered boolean not null default false,
  components jsonb,
  bands jsonb,
  source_hash bytea,
  lead_status text not null default 'new',
  constraint placement_attempts_name_length check (char_length(btrim(full_name)) between 5 and 80),
  constraint placement_attempts_phone_format check (phone ~ '^\+?[0-9]{8,15}$'),
  constraint placement_attempts_email_format check (email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$'),
  constraint placement_attempts_email_length check (char_length(email) <= 120),
  constraint placement_attempts_age_range check (age between 7 and 18),
  constraint placement_attempts_age_band_allowed check (age_band in ('7-9', '10-12', '13-15', '16-18')),
  constraint placement_attempts_pool_allowed check (pool in ('junior', 'teen')),
  constraint placement_attempts_locale_allowed check (locale in ('ar', 'en')),
  constraint placement_attempts_consent_required check (consent_given),
  constraint placement_attempts_status_allowed check (status in ('in_progress', 'completed', 'abandoned')),
  constraint placement_attempts_band_allowed check (
    achieved_band is null or achieved_band in ('pre-a1', 'A1', 'A2', 'B1', 'B2')
  ),
  constraint placement_attempts_score_range check (score_percent is null or (score_percent >= 0 and score_percent <= 100)),
  constraint placement_attempts_start_level_allowed check (start_level is null or start_level between 1 and 4),
  constraint placement_attempts_lead_status_allowed check (lead_status in ('new', 'contacted', 'closed')),
  constraint placement_attempts_position_range check (position >= 0 and position <= 40)
);

create index if not exists placement_attempts_created_idx on public.placement_attempts (created_at desc);
create index if not exists placement_attempts_lead_status_idx on public.placement_attempts (lead_status, created_at desc);

create table if not exists public.placement_answers (
  id bigserial primary key,
  attempt_id uuid not null references public.placement_attempts(id) on delete cascade,
  position integer not null check (position >= 0 and position <= 40),
  item_id text not null check (item_id ~ '^[a-z0-9-]{3,40}$'),
  band text not null check (band in ('A1', 'A2', 'B1', 'B2')),
  section text not null check (section in ('grammar', 'vocabulary', 'reading')),
  chosen smallint check (chosen is null or (chosen >= 0 and chosen <= 3)),
  correct boolean not null,
  elapsed_ms integer not null check (elapsed_ms >= 0),
  created_at timestamptz not null default now(),
  unique (attempt_id, position)
);

create table if not exists public.placement_certificates (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{10}$'),
  attempt_id uuid not null unique references public.placement_attempts(id) on delete cascade,
  level text not null check (level in ('A1', 'A2', 'B1', 'B2')),
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);

create index if not exists placement_certificates_attempt_idx on public.placement_certificates (attempt_id);

create table if not exists public.placement_source_throttle (
  source_hash bytea primary key,
  window_started_at timestamptz not null default now(),
  attempts integer not null default 0 check (attempts >= 0),
  last_attempt_at timestamptz not null default now()
);

create index if not exists placement_source_throttle_last_attempt_idx
  on public.placement_source_throttle (last_attempt_at);

-- --------------------------------------------------------------------------
-- Row level security: no client role may touch any of these tables.
-- --------------------------------------------------------------------------
alter table public.placement_attempts enable row level security;
alter table public.placement_attempts force row level security;
alter table public.placement_answers enable row level security;
alter table public.placement_answers force row level security;
alter table public.placement_certificates enable row level security;
alter table public.placement_certificates force row level security;
alter table public.placement_source_throttle enable row level security;
alter table public.placement_source_throttle force row level security;

revoke all on table public.placement_attempts from anon, authenticated;
revoke all on table public.placement_answers from anon, authenticated;
revoke all on table public.placement_certificates from anon, authenticated;
revoke all on table public.placement_source_throttle from anon, authenticated;
revoke all on sequence public.placement_answers_id_seq from anon, authenticated;

-- A row policy decides which rows a role may see; it grants no privilege. The
-- revokes above strip every table privilege from authenticated, so without these
-- grants the staff queue fails with "permission denied" before any policy is
-- consulted: its select covers placement_attempts and the embedded
-- placement_certificates(code), and its only write is the lead status.
grant select on table public.placement_attempts to authenticated;
grant select on table public.placement_certificates to authenticated;
grant update (lead_status) on table public.placement_attempts to authenticated;

-- Staff read the queue; only an administrator may move a lead along.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'placement_attempts'
      and policyname = 'placement_attempts_admin_read'
  ) then
    create policy placement_attempts_admin_read on public.placement_attempts
      for select to authenticated using (public.is_admin());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'placement_attempts'
      and policyname = 'placement_attempts_admin_update_lead'
  ) then
    create policy placement_attempts_admin_update_lead on public.placement_attempts
      for update to authenticated
      using (public.is_admin())
      with check (public.is_admin());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'placement_answers'
      and policyname = 'placement_answers_admin_read'
  ) then
    create policy placement_answers_admin_read on public.placement_answers
      for select to authenticated using (public.is_admin());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'placement_certificates'
      and policyname = 'placement_certificates_admin_read'
  ) then
    create policy placement_certificates_admin_read on public.placement_certificates
      for select to authenticated using (public.is_admin());
  end if;
end;
$$;

-- --------------------------------------------------------------------------
-- Per-source counter for the function in front of the tables.
-- --------------------------------------------------------------------------
create or replace function public.placement_source_hit(p_source_hash text)
returns integer
language plpgsql
security definer
set search_path = public
volatile
as $$
declare
  v_hash bytea := decode(p_source_hash, 'hex');
  v_attempts integer;
  -- One family may retry once; a script may not.
  c_window constant interval := interval '1 hour';
begin
  if v_hash is null or octet_length(v_hash) <> 32 then
    raise exception 'invalid source key' using errcode = '22023';
  end if;

  delete from public.placement_source_throttle
   where last_attempt_at < now() - interval '1 day';

  insert into public.placement_source_throttle as t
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

revoke all on function public.placement_source_hit(text) from public;
revoke all on function public.placement_source_hit(text) from anon, authenticated;
grant execute on function public.placement_source_hit(text) to service_role;

-- The edge function writes as service_role; table privileges are not automatic
-- for tables created outside the dashboard defaults, so grant them explicitly.
grant all on table public.placement_attempts, public.placement_answers,
  public.placement_certificates, public.placement_source_throttle to service_role;
grant all on sequence public.placement_answers_id_seq to service_role;

commit;
