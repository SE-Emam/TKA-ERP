-- ===========================================================================
-- Decision 4, completed - the outbox has a send path, not just a row
--
-- What 20261249000000 delivered: the excuse flow writes a row into
-- public.notification_outbox inside the same transaction as the review, so a
-- closed tab cannot lose a notification. What it did not deliver: anything that
-- actually sends. A queued row with no drain is a promise, not a message.
--
-- Rodaina's acceptance criteria: an actual send path, scheduled or runnable on
-- the hosted side, using the existing send-email function or a safe drain
-- function, with mark sent/failed and a clear attempt cap.
--
-- What this file adds:
--   * `locked_at` on the outbox, so a claim is visible and a crashed drain does
--     not strand a row in `processing` forever;
--   * `notification_outbox_claim(limit)` - hands out up to N rows, oldest
--     first, respecting `next_attempt_at`, skipping rows at the attempt cap and
--     skipping rows another drain already holds (`for update skip locked`);
--   * `notification_outbox_mark(id, ok, error_code)` - sent, or queued again
--     with a backoff until the cap, then failed with `attempt_cap_reached`. The
--     row is never deleted: the excuse review that queued it stays auditable;
--   * `notification_outbox_reap()` - returns stale claims to `queued`, or fails
--     them at the cap, and counts what it moved. Pure SQL, safe to schedule;
--   * the job registration, in public.scheduled_jobs, for both the reap and a
--     drain run, with the drain left `manual` because it needs mail credentials
--     and a caller that is allowed to send.
--
-- The send itself is `supabase/functions/drain-notification-outbox`, which
-- claims, sends over the same SMTP path as send-email, and marks. send-email
-- itself cannot be the bulk sender: it requires an administrator's signed-in
-- token per message, and a drain has no such token. That is why the drain is
-- its own function with its own caller check, not a loop over send-email.
--
-- WHAT MUST BE TRUE ON HOSTED FOR THIS TO SEND (not verifiable from the repo):
--   1. GMAIL_USER and GMAIL_APP_PASSWORD set in the project's function secrets;
--      without them the drain refuses and marks `mail_not_configured` - it does
--      not silently drop the row;
--   2. the function deployed (the repo only carries the source);
--   3. a scheduler that calls it - pg_cron with pg_net, a Supabase cron
--      trigger, or the office running it. The job row below records which of
--      these is in place; until one is, the drain is runnable, not running.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. A visible claim
-- ---------------------------------------------------------------------------
alter table public.notification_outbox
  add column if not exists locked_at timestamptz;

comment on column public.notification_outbox.locked_at is
  'When a drain claimed the row. A claim older than 15 minutes is treated as a dead drain and returned to the queue by notification_outbox_reap().';

-- ---------------------------------------------------------------------------
-- 2. The attempt cap, in one place
-- ---------------------------------------------------------------------------
create or replace function public.notification_outbox_attempt_cap()
returns integer
language sql
immutable
as $$ select 5 $$;

comment on function public.notification_outbox_attempt_cap() is
  'Decision 4 (2026-12-22): a queued notification is tried five times, then marked failed with attempt_cap_reached. Five covers a mailbox outage without retrying a dead address forever.';

-- ---------------------------------------------------------------------------
-- 3. Claim
-- ---------------------------------------------------------------------------
create or replace function public.notification_outbox_claim(p_limit integer default 20)
returns setof public.notification_outbox
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cap integer := public.notification_outbox_attempt_cap();
  v_limit integer := greatest(coalesce(p_limit, 20), 0);
begin
  -- The drain runs with the service role, so auth.uid() is null there. An
  -- administrator may also run it by hand from the dashboard.
  if not (public.is_admin() or auth.uid() is null) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if v_limit = 0 then
    return;
  end if;

  return query
  with claimable as (
    select o.id
      from public.notification_outbox o
     where o.status = 'queued'
       and o.attempts < v_cap
       and (o.next_attempt_at is null or o.next_attempt_at <= now())
     order by o.created_at
     limit v_limit
     for update skip locked
  )
  update public.notification_outbox o
     set status = 'processing',
         attempts = o.attempts + 1,
         locked_at = now()
    from claimable c
   where o.id = c.id
  returning o.*;
end;
$$;

revoke all on function public.notification_outbox_claim(integer) from public;
revoke all on function public.notification_outbox_claim(integer) from anon;
-- An administrator may run the drain by hand; the gate inside the function is
-- what decides, not the grant.
grant execute on function public.notification_outbox_claim(integer) to authenticated, service_role;

comment on function public.notification_outbox_claim(integer) is
  'Decision 4 (2026-12-22): hands a drain up to N queued notifications, oldest first, incrementing attempts and marking the claim. Never returns a row twice in one pass, and never returns a row at the attempt cap.';

-- ---------------------------------------------------------------------------
-- 4. Mark the outcome
-- ---------------------------------------------------------------------------
create or replace function public.notification_outbox_mark(
  p_id uuid,
  p_ok boolean,
  p_error_code text default null
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cap integer := public.notification_outbox_attempt_cap();
  v_attempts integer;
  v_status text;
begin
  if not (public.is_admin() or auth.uid() is null) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select o.attempts, o.status into v_attempts, v_status
    from public.notification_outbox o
   where o.id = p_id
   for update;

  if not found then
    raise exception 'notification_not_found' using errcode = '22023';
  end if;

  if p_ok then
    update public.notification_outbox o
       set status = 'sent',
           delivered_at = now(),
           locked_at = null,
           next_attempt_at = null,
           last_error_code = null
     where o.id = p_id;
    return 'sent';
  end if;

  if v_attempts >= v_cap then
    update public.notification_outbox o
       set status = 'failed',
           locked_at = null,
           next_attempt_at = null,
           last_error_code = coalesce(nullif(p_error_code, ''), 'attempt_cap_reached')
     where o.id = p_id;
    return 'failed';
  end if;

  -- Backoff: 5, 15, 30, 60 minutes. The row stays queued; nothing is lost.
  update public.notification_outbox o
     set status = 'queued',
         locked_at = null,
         next_attempt_at = now() + (interval '5 minutes' * power(2, greatest(v_attempts - 1, 0))),
         last_error_code = coalesce(nullif(p_error_code, ''), 'send_failed')
   where o.id = p_id;

  return 'queued';
end;
$$;

revoke all on function public.notification_outbox_mark(uuid, boolean, text) from public;
revoke all on function public.notification_outbox_mark(uuid, boolean, text) from anon;
grant execute on function public.notification_outbox_mark(uuid, boolean, text) to authenticated, service_role;

comment on function public.notification_outbox_mark(uuid, boolean, text) is
  'Decision 4 (2026-12-22): records the outcome of one delivery. sent, or queued again with a backoff until the cap, then failed with the error code kept. The row is never deleted.';

-- ---------------------------------------------------------------------------
-- 5. Reap dead claims
-- ---------------------------------------------------------------------------
create or replace function public.notification_outbox_reap()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cap integer := public.notification_outbox_attempt_cap();
  v_moved integer := 0;
begin
  if not (public.is_admin() or auth.uid() is null) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  with stale as (
    select o.id, o.attempts
      from public.notification_outbox o
     where o.status = 'processing'
       and o.locked_at < now() - interval '15 minutes'
  )
  update public.notification_outbox o
     set status = case when s.attempts >= v_cap then 'failed' else 'queued' end,
         locked_at = null,
         last_error_code = case when s.attempts >= v_cap then 'attempt_cap_reached' else coalesce(o.last_error_code, 'drain_lost') end
    from stale s
   where o.id = s.id;

  get diagnostics v_moved = row_count;
  return v_moved;
end;
$$;

revoke all on function public.notification_outbox_reap() from public;
revoke all on function public.notification_outbox_reap() from anon;
grant execute on function public.notification_outbox_reap() to authenticated, service_role;

comment on function public.notification_outbox_reap() is
  'Decision 4 (2026-12-22): a claim older than 15 minutes is a dead drain. Returns those rows to the queue, or fails them at the attempt cap. Safe to run on a schedule; touches only rows nobody is holding.';

-- ---------------------------------------------------------------------------
-- 6. Register the jobs. Registered, not claimed as running.
-- ---------------------------------------------------------------------------
insert into public.scheduled_jobs (name, cadence, command, enabled, scheduler, note)
values (
  'reap-notification-outbox',
  'every 15 minutes, server time',
  'select public.notification_outbox_reap();',
  true,
  'not_installed',
  'Pure SQL and safe on any schedule, but pg_cron is available and not installed on hosted, so this job is NOT running. Enable pg_cron, then run select public.register_scheduled_jobs().'
)
on conflict (name) do update
  set cadence = excluded.cadence,
      command = excluded.command,
      updated_at = now();

insert into public.scheduled_jobs (name, cadence, command, enabled, scheduler, note)
values (
  'drain-notification-outbox',
  'every 5 minutes, server time',
  'POST /functions/v1/drain-notification-outbox (x-drain-key)',
  true,
  'external',
  'The drain calls SMTP, so it cannot be a pg_cron SQL job. It is NOT running: it needs GMAIL_USER and GMAIL_APP_PASSWORD in the project function secrets, DRAIN_KEY set, the function deployed, and a scheduler (Supabase cron trigger or external cron) calling POST /functions/v1/drain-notification-outbox with the x-drain-key header.'
)
on conflict (name) do update
  set cadence = excluded.cadence,
      command = excluded.command,
      updated_at = now();

-- ---------------------------------------------------------------------------
-- 7. Registration, and the loud failure
--
--    pg_cron is available on hosted and NOT installed (checked 2026-12-22).
--    This file redefines register_scheduled_jobs() to cover both SQL jobs, then
--    calls it. When the extension is missing it records `not_installed` and
--    raises a WARNING naming the exact hosted step; it does not leave a quiet
--    `manual` marker that reads like a schedule.
--
--    THE HOSTED STEPS (after the merge, in this order):
--      1. Dashboard -> Database -> Extensions -> pg_cron -> Enable
--      2. select public.register_scheduled_jobs();
--      3. set the function secrets GMAIL_USER, GMAIL_APP_PASSWORD and DRAIN_KEY
--      4. deploy supabase/functions/drain-notification-outbox
--      5. schedule a POST to /functions/v1/drain-notification-outbox with the
--         x-drain-key header, every 5 minutes
--    Until 3 and 4 are done the drain answers 503 mail_not_configured and sends
--    nothing. That is the current state and the delivery says so.
-- ---------------------------------------------------------------------------
create or replace function public.register_scheduled_jobs()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_installed boolean;
  v_count integer := 0;
begin
  if not (public.is_admin() or auth.uid() is null) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select exists (select 1 from pg_extension where extname = 'pg_cron') into v_installed;
  if not v_installed then
    raise exception 'pg_cron_not_installed'
      using errcode = '0A000',
            detail = 'Enable pg_cron first: Dashboard -> Database -> Extensions -> pg_cron -> Enable (or: create extension if not exists pg_cron;), then run select public.register_scheduled_jobs().';
  end if;

  perform cron.schedule(
    'purge-absence-excuse-reasons',
    '0 3 1 * *',
    $cron$select public.purge_absence_excuse_reasons(now() - interval '12 months', false);$cron$
  );
  update public.scheduled_jobs
     set scheduler = 'pg_cron',
         note = 'Registered with pg_cron by register_scheduled_jobs().',
         updated_at = now()
   where name = 'purge-absence-excuse-reasons';
  v_count := v_count + 1;

  perform cron.schedule(
    'reap-notification-outbox',
    '*/15 * * * *',
    $cron$select public.notification_outbox_reap();$cron$
  );
  update public.scheduled_jobs
     set scheduler = 'pg_cron',
         note = 'Registered with pg_cron by register_scheduled_jobs().',
         updated_at = now()
   where name = 'reap-notification-outbox';
  v_count := v_count + 1;

  return v_count;
end;
$$;

revoke all on function public.register_scheduled_jobs() from public;
revoke all on function public.register_scheduled_jobs() from anon, authenticated;
grant execute on function public.register_scheduled_jobs() to service_role;

do $$
begin
  begin
    perform public.register_scheduled_jobs();
    raise notice 'scheduled jobs registered with pg_cron';
  exception when others then
    update public.scheduled_jobs
       set scheduler = 'not_installed',
           note = 'pg_cron is available on this project but not installed, so this job is NOT running. Enable it (Dashboard -> Database -> Extensions -> pg_cron), then run: select public.register_scheduled_jobs();',
           updated_at = now()
     where name in ('purge-absence-excuse-reasons', 'reap-notification-outbox');
    raise warning 'SCHEDULED JOBS NOT RUNNING: % Enable pg_cron, then run select public.register_scheduled_jobs().', sqlerrm;
  end;
end $$;

commit;
