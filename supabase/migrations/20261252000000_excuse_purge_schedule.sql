-- ===========================================================================
-- Decision 5, second form: the purge runs on a schedule (approved 2026-12-22)
-- Prepare-only: delivered as a patch, NOT applied to the hosted project.
-- ===========================================================================
-- WHAT "THE LEVEL ENDS" MEANS - the approved definition, stated plainly
--   A request is purged when the student's level ended more than twelve months
--   before the run. The level end is:
--       1. the enrolment's `ended_at`, when the student's enrolment has one;
--       2. otherwise the last NON-CANCELLED session of the group.
--   That is the definition Emam approved. It is implemented here, not passed in
--   by the caller, so two operators cannot purge on two different rules.
--
-- THE SCHEDULE
--   Monthly, on the first day, at 03:00 server time, over a twelve-month
--   cutoff: `select public.purge_absence_excuse_reasons(now() - interval '12
--   months', false)`.
--   * If pg_cron is available the job is registered by name
--     (`purge-absence-excuse-reasons`) and the outcome is written to
--     `scheduled_jobs`;
--   * if it is not, nothing pretends to be scheduled: the same row is written
--     with the exact command and cadence and a note saying it must be run
--     manually. `scheduled_jobs` is the record either way.
--
-- STEP 2 of decision 12 is verified here: after the backfill in
-- 20261250000000, no dated lesson may be left without a number.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. The record of scheduled work, and the purge itself
-- ---------------------------------------------------------------------------
create table if not exists public.scheduled_jobs (
  name text primary key,
  cadence text not null,
  command text not null,
  enabled boolean not null default true,
  scheduler text not null check (scheduler in ('pg_cron', 'manual', 'not_installed', 'external')),
  note text,
  updated_at timestamptz not null default now()
);

comment on table public.scheduled_jobs is
  'The documented scheduled runs. One row per job, with the exact command and cadence, and whether pg_cron took it or the office runs it by hand.';

alter table public.scheduled_jobs enable row level security;
alter table public.scheduled_jobs force row level security;
revoke all on public.scheduled_jobs from anon, authenticated;

drop function if exists public.purge_absence_excuse_reasons(timestamptz, boolean, text, integer);

create or replace function public.purge_absence_excuse_reasons(
  p_cutoff timestamptz,
  p_dry_run boolean default true,
  p_limit integer default 500
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_purged integer := 0;
  v_ids uuid[];
begin
  if p_cutoff is null then
    raise exception 'cutoff_required' using errcode = '22023';
  end if;

  -- EXECUTE is granted to service_role (the scheduler) and to authenticated so
  -- an administrator can run it by hand; a null auth.uid() is the scheduler.
  if not (public.is_admin() or auth.uid() is null) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  with candidates as (
    select e.id
      from public.absence_excuses e
      join public.attendance_records ar on ar.id = e.attendance_id
      join public.groups g on g.id = ar.group_id
      left join lateral (
        select max(l.starts_at) as last_lesson
          from public.lessons l
         where l.group_id = g.id
           and l.status <> 'cancelled'
      ) ll on true
      left join lateral (
        select max(en.ended_at) as enrollment_end
          from public.group_memberships gm
          join public.enrollments en on en.id = gm.enrollment_id
         where gm.group_id = g.id
           and gm.student_id = e.student_id
      ) ee on true
     where e.reason is not null
       -- The approved definition: enrolment end when present, else the last
       -- non-cancelled session.
       and coalesce(ee.enrollment_end, ll.last_lesson) < p_cutoff
     order by e.submitted_at asc
     limit greatest(1, least(coalesce(p_limit, 500), 2000))
  )
  select coalesce(array_agg(candidates.id), '{}'::uuid[]) into v_ids from candidates;

  v_purged := coalesce(array_length(v_ids, 1), 0);

  if p_dry_run or v_purged = 0 then
    return v_purged;
  end if;

  update public.absence_excuses
     set reason = null, reason_purged_at = now()
   where id = any (v_ids);

  insert into public.audit_events (actor_id, action_key, subject_type, subject_id, metadata)
  values (auth.uid(), 'guardian.excuse_reason_purged', 'absence_excuse_purge', null, '{}'::jsonb);

  return v_purged;
end;
$$;

comment on function public.purge_absence_excuse_reasons(timestamptz, boolean, integer) is
  'Purges excuse free text older than the caller-supplied cutoff, keeping status and decision. Level end = enrolment ended_at when present, else the last non-cancelled session (approved 2026-12-22). Dry run by default.';

revoke all on function public.purge_absence_excuse_reasons(timestamptz, boolean, integer) from public;
revoke all on function public.purge_absence_excuse_reasons(timestamptz, boolean, integer) from anon;
grant execute on function public.purge_absence_excuse_reasons(timestamptz, boolean, integer) to authenticated;
grant execute on function public.purge_absence_excuse_reasons(timestamptz, boolean, integer) to service_role;

-- ---------------------------------------------------------------------------
-- 2. Register the schedule: pg_cron when it is there, a documented run when not
-- ---------------------------------------------------------------------------
insert into public.scheduled_jobs (name, cadence, command, enabled, scheduler, note)
values (
  'purge-absence-excuse-reasons',
  'monthly, day 1 at 03:00 server time',
  'select public.purge_absence_excuse_reasons(now() - interval ''12 months'', false);',
  true,
  'not_installed',
  'pg_cron is available on this project but not installed. Enable it, then run select public.register_scheduled_jobs(). Until then this job does not run.'
)
on conflict (name) do update
  set cadence = excluded.cadence,
      command = excluded.command,
      updated_at = now();

-- ---------------------------------------------------------------------------
-- 6. Registration, and what happens when pg_cron is not installed
--
--    pg_cron is available on the hosted project but NOT installed (checked
--    2026-12-22). A migration cannot install an extension that needs a
--    dashboard toggle, so this file does the loud thing instead of the quiet
--    one: it tries to register, and when it cannot it records `not_installed`
--    on the job and raises a WARNING naming the exact step to take.
--
--    THE HOSTED STEP (run once, after the merge):
--      1. Dashboard -> Database -> Extensions -> pg_cron -> Enable
--         (or: create extension if not exists pg_cron;)
--      2. select public.register_scheduled_jobs();
--    Step 2 is safe to re-run: it schedules by job name and updates the row.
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

  return v_count;
end;
$$;

revoke all on function public.register_scheduled_jobs() from public;
revoke all on function public.register_scheduled_jobs() from anon, authenticated;
grant execute on function public.register_scheduled_jobs() to service_role;

comment on function public.register_scheduled_jobs() is
  'Registers the SQL-only scheduled jobs with pg_cron and records the outcome. Raises pg_cron_not_installed with the exact hosted step when the extension is missing. Safe to re-run.';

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
    raise warning 'SCHEDULED JOB NOT RUNNING (%): % Enable pg_cron, then run select public.register_scheduled_jobs().', 'purge-absence-excuse-reasons', sqlerrm;
  end;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Decision 12, STEP 2 is active: prove it actually renumbered everything
-- ---------------------------------------------------------------------------
do $$
declare
  v_missing integer;
begin
  select count(*)::integer into v_missing
    from public.lessons
   where starts_at is not null and session_number is null;

  if v_missing > 0 then
    raise exception 'session_number_backfill_incomplete: % dated lessons have no session number', v_missing;
  end if;
end $$;

commit;
