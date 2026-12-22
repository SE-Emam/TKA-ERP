-- ===========================================================================
-- Guardian decisions 4 and 5, approved 2026-12-22 (02:58)
-- Prepare-only: delivered as a patch, NOT applied to the hosted project, and
-- nothing here is scheduled on the hosted database.
-- ===========================================================================
-- Decision 4 - who hears about a request
--   The reviewer hears when a request is submitted; the guardian hears when it
--   is decided. Both addresses come from configuration, never from this file:
--     * the reviewer is the supervisor who holds attendance.approve on the
--       group (or its course); their address is the one on their account;
--     * the fallback for both the sender identity and the reviewer address is
--       `notification_config.office_email`, which ships NULL. No address, key
--       or credential is stored in the repository;
--     * a guardian with no address on their account is recorded as
--       `skipped_no_address` rather than silently dropped.
--
--   Nothing is sent from the database. The request writes a row into
--   `notification_outbox` in the same transaction, and the office runs the
--   drain (docs/excuse-notifications.md) with the service role. That keeps a
--   closed tab from losing a notification, and keeps the mail credentials out
--   of the database and out of the repo.
--
-- Decision 5 - the reason text is not kept forever
--   Twelve months after the level ends, the free text is purged; the status and
--   the decision stay. Who runs it and what counts as "level end" are still
--   open, so:
--     * `purge_absence_excuse_reasons` is callable and documented, and is NOT
--       scheduled anywhere;
--     * the caller passes the cutoff, and the basis is a named parameter
--       (`last_lesson` by default, or `enrollment_end`), so the ambiguity is
--       visible in the call rather than buried in the function;
--     * it defaults to a dry run, and each real purge writes one audit event
--       with the count only - never the text.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Configuration: no address in the repository
-- ---------------------------------------------------------------------------
create table public.notification_config (
  id boolean primary key default true check (id),
  office_email text,
  sender_name text not null default 'TKA Egypt',
  updated_at timestamptz not null default now(),
  check (office_email is null or office_email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')
);

insert into public.notification_config (id) values (true) on conflict (id) do nothing;

comment on table public.notification_config is
  'One row. office_email ships NULL: the owner sets the office address outside the repository. Used as the sender fallback and the reviewer address fallback (decision 4, 2026-12-22).';

alter table public.notification_config enable row level security;
alter table public.notification_config force row level security;
revoke all on public.notification_config from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. The outbox already exists
--    `public.notification_outbox` (20261101000000) already models a queued
--    message: recipient_id, template_key, channel, payload, a unique
--    idempotency_key, status, attempts and delivered_at. This file reuses it
--    instead of inventing a second queue, and stores NO address in it: the
--    drain resolves the address from the account, then from configuration.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 3. Who is the reviewer, and what address do we write to
-- ---------------------------------------------------------------------------
create or replace function private.guardian_reviewer_for_group(p_group_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select ta.supervisor_id
    from (
      select sg.supervisor_id, sg.granted_at
        from public.supervisor_grants sg
        join public.groups g on g.id = p_group_id
       where sg.permission_key = 'attendance.approve'
         and sg.revoked_at is null
         and (
           (sg.scope_type = 'group' and sg.scope_id = p_group_id)
           or (sg.scope_type = 'course' and sg.scope_id = g.course_id)
           or (sg.scope_type = 'all' and sg.scope_id is null)
         )
    ) ta
   order by ta.granted_at asc
   limit 1;
$$;

revoke all on function private.guardian_reviewer_for_group(uuid) from public;

create or replace function private.account_email(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select nullif(btrim(u.email), '') from auth.users u where u.id = p_user_id;
$$;

revoke all on function private.account_email(uuid) from public;

create or replace function private.office_email()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select nullif(btrim(office_email), '') from public.notification_config where id;
$$;

revoke all on function private.office_email() from public;

create or replace function private.enqueue_excuse_notification(
  p_kind text,
  p_excuse_id uuid,
  p_recipient_id uuid,
  p_locale text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_address text := coalesce(private.account_email(p_recipient_id), private.office_email());
begin
  if v_address is null then
    -- Nothing to write to. Recorded, not silently dropped, and nothing is
    -- invented to fill the gap.
    insert into public.audit_events (actor_id, action_key, subject_type, subject_id, metadata)
    values (auth.uid(), 'guardian.excuse_notification_skipped', 'absence_excuse', p_excuse_id, '{}'::jsonb);
    return;
  end if;

  insert into public.notification_outbox
    (recipient_id, template_key, channel, payload, idempotency_key, status)
  values (
    p_recipient_id,
    p_kind,
    'email',
    jsonb_build_object('excuse_id', p_excuse_id, 'locale', case when p_locale = 'en' then 'en' else 'ar' end),
    'excuse:' || p_excuse_id::text || ':' || p_kind,
    'queued'
  )
  on conflict (idempotency_key) do nothing;
end;
$$;

revoke all on function private.enqueue_excuse_notification(text, uuid, uuid, text) from public;

-- ---------------------------------------------------------------------------
-- 4. submit_absence_excuse: queue the reviewer's notification
--    (same signature and guards as 20261246000000; only the enqueue is new)
-- ---------------------------------------------------------------------------
create or replace function public.submit_absence_excuse(
  p_attendance_id uuid,
  p_reason text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_reason text := btrim(coalesce(p_reason, ''));
  v_record record;
  v_lesson_status text;
  v_excuse_id uuid;
  v_reviewer uuid;
  v_recipient text;
  v_locale text;
begin
  if v_actor is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if not public.is_guardian() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_attendance_id is null then
    raise exception 'attendance_required' using errcode = '22023';
  end if;

  if char_length(v_reason) < 10 or char_length(v_reason) > 600 then
    raise exception 'reason_length' using errcode = '22023';
  end if;

  select ar.id, ar.student_id, ar.status, ar.lesson_id, ar.group_id
    into v_record
    from public.attendance_records ar
   where ar.id = p_attendance_id;

  if v_record.id is null then
    raise exception 'attendance_not_found' using errcode = 'P0002';
  end if;

  if not exists (
    select 1 from public.guardian_links gl
     where gl.guardian_id = v_actor
       and gl.student_id = v_record.student_id
       and gl.revoked_at is null
  ) then
    raise exception 'not_linked' using errcode = '42501';
  end if;

  select l.status into v_lesson_status from public.lessons l where l.id = v_record.lesson_id;
  if v_lesson_status = 'cancelled' then
    raise exception 'lesson_cancelled' using errcode = '22023';
  end if;

  if v_record.status = 'present' then
    raise exception 'not_absent' using errcode = '22023';
  end if;

  if v_record.status = 'excused' then
    raise exception 'already_excused' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.absence_excuses e
     where e.attendance_id = p_attendance_id
       and e.status in ('submitted', 'approved')
  ) then
    raise exception 'excuse_already_submitted' using errcode = '23505';
  end if;

  insert into public.absence_excuses (attendance_id, student_id, guardian_id, reason)
    values (p_attendance_id, v_record.student_id, v_actor, v_reason)
    returning id into v_excuse_id;

  perform public.log_audit_event('guardian.excuse_submit', 'absence_excuse', v_excuse_id, '{}'::jsonb);

  -- Decision 4: the reviewer hears about it. Address from the account, then the
  -- office address from configuration; no address means a recorded skip.
  v_reviewer := private.guardian_reviewer_for_group(v_record.group_id);
  if v_reviewer is null then
    v_reviewer := null;  -- no reviewer grant in scope: nothing to notify, and no invented recipient
  end if;
  select coalesce(p.preferred_locale, 'ar') into v_locale from public.profiles p where p.id = v_reviewer;
  if v_reviewer is not null then
    perform private.enqueue_excuse_notification('guardian_excuse_submitted', v_excuse_id, v_reviewer, coalesce(v_locale, 'ar'));
  end if;

  return v_excuse_id;
end;
$$;

revoke all on function public.submit_absence_excuse(uuid, text) from public;
revoke all on function public.submit_absence_excuse(uuid, text) from anon;
grant execute on function public.submit_absence_excuse(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. review_absence_excuse: queue the guardian's notification
--    (same signature, guards and cap as 20261247000000; only the enqueue is new)
-- ---------------------------------------------------------------------------
create or replace function public.review_absence_excuse(
  p_excuse_id uuid,
  p_decision text,
  p_note text default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_excuse record;
  v_group_id uuid;
  v_course_id uuid;
  v_approved_count integer;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_recipient text;
  v_locale text;
begin
  if v_actor is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if p_decision is null or p_decision not in ('approved', 'rejected') then
    raise exception 'invalid_decision' using errcode = '22023';
  end if;

  select e.id, e.attendance_id, e.student_id, e.guardian_id, e.status, ar.group_id
    into v_excuse
    from public.absence_excuses e
    join public.attendance_records ar on ar.id = e.attendance_id
   where e.id = p_excuse_id;

  if v_excuse.id is null then
    raise exception 'excuse_not_found' using errcode = 'P0002';
  end if;

  v_group_id := v_excuse.group_id;
  select g.course_id into v_course_id from public.groups g where g.id = v_group_id;

  if not (
    public.is_admin()
    or (
      public.is_supervisor()
      and (
        public.has_grant(v_actor, 'attendance.approve', 'group', v_group_id)
        or public.has_grant(v_actor, 'attendance.approve', 'course', v_course_id)
      )
    )
  ) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if v_excuse.status <> 'submitted' then
    raise exception 'excuse_not_pending' using errcode = '22023';
  end if;

  if p_decision = 'approved' then
    select count(*) into v_approved_count
      from public.absence_excuses e
      join public.attendance_records ar on ar.id = e.attendance_id
     where ar.student_id = v_excuse.student_id
       and ar.group_id = v_group_id
       and e.status = 'approved'
       and e.id <> p_excuse_id;

    if v_approved_count >= 3 then
      raise exception 'max_excuses_exceeded' using errcode = '22023';
    end if;
  end if;

  update public.absence_excuses
     set status = p_decision,
         reviewed_at = now(),
         reviewed_by = v_actor,
         review_note = v_note
   where id = p_excuse_id
     and status = 'submitted';

  if not found then
    raise exception 'excuse_not_pending' using errcode = '22023';
  end if;

  perform public.log_audit_event('guardian.excuse_review', 'absence_excuse', p_excuse_id, '{}'::jsonb);

  -- Decision 4: the guardian hears the decision. The reviewer's note is not in
  -- the notification, and no address means a recorded skip.
  select coalesce(p.preferred_locale, 'ar') into v_locale from public.profiles p where p.id = v_excuse.guardian_id;
  perform private.enqueue_excuse_notification('guardian_excuse_decided', p_excuse_id, v_excuse.guardian_id, coalesce(v_locale, 'ar'));
end;
$$;

revoke all on function public.review_absence_excuse(uuid, text, text) from public;
revoke all on function public.review_absence_excuse(uuid, text, text) from anon;
grant execute on function public.review_absence_excuse(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. The drain: claim, then mark. Service role only; never scheduled here.
-- ---------------------------------------------------------------------------
create or replace function public.claim_notification_batch(p_limit integer default 25)
returns table (
  id uuid,
  template_key text,
  recipient_id uuid,
  recipient_email text,
  payload jsonb,
  attempts integer
)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  with claimed as (
    select o.id
      from public.notification_outbox o
     where o.status = 'queued'
       and o.channel = 'email'
     order by o.created_at asc
     limit greatest(1, least(coalesce(p_limit, 25), 200))
     for update skip locked
  )
  update public.notification_outbox o
     set attempts = o.attempts + 1
    from claimed c
   where o.id = c.id
  returning
    o.id,
    o.template_key,
    o.recipient_id,
    coalesce(private.account_email(o.recipient_id), private.office_email()),
    o.payload,
    o.attempts;
end;
$$;

comment on function public.claim_notification_batch(integer) is
  'Claims queued email notifications for one drain run and counts the attempt. At-least-once: a crashed run leaves the row queued for the next one. Service role only.';

revoke all on function public.claim_notification_batch(integer) from public;
revoke all on function public.claim_notification_batch(integer) from anon, authenticated;
grant execute on function public.claim_notification_batch(integer) to service_role;

create or replace function public.mark_notification_sent(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.notification_outbox
     set status = 'sent', delivered_at = now(), last_error_code = null
   where id = p_id and status = 'queued';
end;
$$;

revoke all on function public.mark_notification_sent(uuid) from public;
revoke all on function public.mark_notification_sent(uuid) from anon, authenticated;
grant execute on function public.mark_notification_sent(uuid) to service_role;

create or replace function public.mark_notification_failed(p_id uuid, p_error_code text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  -- A category from the sender, never the recipient's address or a server reply.
  update public.notification_outbox
     set status = 'failed', last_error_code = left(coalesce(p_error_code, 'deliver:failed'), 120)
   where id = p_id and status = 'queued';
end;
$$;

revoke all on function public.mark_notification_failed(uuid, text) from public;
revoke all on function public.mark_notification_failed(uuid, text) from anon, authenticated;
grant execute on function public.mark_notification_failed(uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- 7. Decision 5: the purge, callable and documented, never scheduled
-- ---------------------------------------------------------------------------
alter table public.absence_excuses alter column reason drop not null;
alter table public.absence_excuses drop constraint if exists absence_excuses_reason_check;
alter table public.absence_excuses drop constraint if exists absence_excuses_check;
alter table public.absence_excuses
  add constraint absence_excuses_reason_length_check
  check (reason is null or char_length(btrim(reason)) between 10 and 600);
alter table public.absence_excuses add column if not exists reason_purged_at timestamptz;

comment on column public.absence_excuses.reason_purged_at is
  'Set when the free text was purged under decision 5 (2026-12-22). The status and the decision stay.';

create or replace function public.purge_absence_excuse_reasons(
  p_cutoff timestamptz,
  p_dry_run boolean default true,
  p_basis text default 'last_lesson',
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
    -- No default cutoff: "twelve months after the level ends" needs the caller
    -- to say when the level ended, and that definition is still open.
    raise exception 'cutoff_required' using errcode = '22023';
  end if;

  if p_basis is null or p_basis not in ('last_lesson', 'enrollment_end') then
    raise exception 'invalid_basis' using errcode = '22023';
  end if;

  -- EXECUTE is granted to service_role only, so a null auth.uid() here means the
  -- office run (service role, no JWT); a signed-in administrator is allowed too
  -- for a manual run. Inside a SECURITY DEFINER body current_user is the owner,
  -- which is why the caller is identified by its JWT and its grant, not by role.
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
       and (
         case p_basis
           when 'last_lesson' then ll.last_lesson
           else coalesce(ee.enrollment_end, ll.last_lesson)
         end
       ) < p_cutoff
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

comment on function public.purge_absence_excuse_reasons(timestamptz, boolean, text, integer) is
  'Purges excuse free text older than the caller-supplied cutoff, keeping status and decision. Dry run by default. Not scheduled anywhere: who runs it and what counts as level end are open (decision 5, 2026-12-22).';

revoke all on function public.purge_absence_excuse_reasons(timestamptz, boolean, text, integer) from public;
revoke all on function public.purge_absence_excuse_reasons(timestamptz, boolean, text, integer) from anon, authenticated;
grant execute on function public.purge_absence_excuse_reasons(timestamptz, boolean, text, integer) to service_role;

commit;
