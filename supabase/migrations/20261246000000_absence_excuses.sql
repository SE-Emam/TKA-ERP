-- ===========================================================================
-- Absence excuses: a guardian's request, stored and waiting for a reviewer
-- Item 1b of the owner's request of 2026-12-21 (guardian attendance + excuses).
-- Prepare-only: this file is delivered as a patch and is NOT applied to the
-- hosted project.
-- ===========================================================================
-- What this does and does not decide
-- ----------------------------------
-- The guardian desk had a modal that said "not connected" and saved nothing.
-- This migration gives the request a real home, and stops there on purpose:
--
--   * a request is stored with status `submitted` and has NO effect on the
--     attendance record. `attendance_records` stays the trainer's record, and
--     it is frozen once approved (trigger in 20261102000000);
--   * there is no approval function here. Who reviews an excuse, and what an
--     approval changes, are decisions 1 and 3 in the decisions file of
--     2026-12-21 and are not the code's to invent;
--   * the three-accepted-excuses cap of D-36 belongs to `record_attendance`
--     (per group and student, on excused attendance rows). It is not copied
--     here, because the cap applies to accepted excuses, and nothing is
--     accepted until a reviewer exists (decision 2);
--   * the submission window and the retention period of the reason text are
--     decisions 5 and 11 in that file. No window is enforced here, and the text
--     is kept with the row.
--
-- Access
-- ------
-- The table has RLS enabled and forced with no policy at all, and every grant is
-- revoked from anon and authenticated. There is no direct read or write path:
-- the two functions below are the only doors, and both re-check the caller.
--
--   submit_absence_excuse(p_attendance_id, p_reason)
--     authenticated + active guardian role + an ACTIVE guardian link to the
--     student on that attendance row; the row must be a real absence
--     (`absent`), its lesson must not be cancelled, the reason must be between
--     10 and 600 characters after trimming, and no live request may already
--     exist for that session. Writes one row and one audit event.
--
--   guardian_absence_excuses(p_student_id)
--     the caller's OWN submissions for a linked student: status, the reason
--     they wrote, and the dates. The reviewer's note is not returned
--     (decision 7). A revoked link reads nothing.
--
-- Revoking a link stops both doors immediately, and the rows stay for the
-- academy (decision 8).
-- ===========================================================================

begin;

create table public.absence_excuses (
  id uuid primary key default gen_random_uuid(),
  attendance_id uuid not null references public.attendance_records(id) on delete restrict,
  student_id uuid not null references auth.users(id) on delete restrict,
  guardian_id uuid not null references auth.users(id) on delete restrict,
  reason text not null check (char_length(btrim(reason)) between 10 and 600),
  status text not null default 'submitted' check (status in ('submitted', 'approved', 'rejected')),
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete restrict,
  review_note text,
  check (char_length(btrim(reason)) > 0),
  check ((reviewed_at is null and reviewed_by is null) or (reviewed_at is not null and reviewed_by is not null))
);

comment on table public.absence_excuses is
  'A guardian''s absence-excuse request for one recorded absence. Submitted only; review and its effect on attendance are owner decisions of 2026-12-21.';
comment on column public.absence_excuses.reason is
  'Free text the guardian wrote. Retention is an open owner decision (2026-12-21, decision 5).';
comment on column public.absence_excuses.review_note is
  'Reviewer note, never returned to the guardian by guardian_absence_excuses.';

-- One live request per session: a rejected request may be replaced, an open or
-- approved one may not be duplicated.
create unique index one_live_absence_excuse
  on public.absence_excuses(attendance_id)
  where status in ('submitted', 'approved');

create index absence_excuses_student_submitted_idx
  on public.absence_excuses(student_id, submitted_at desc);

alter table public.absence_excuses enable row level security;
alter table public.absence_excuses force row level security;
revoke all on public.absence_excuses from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. submit_absence_excuse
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

  select ar.id, ar.student_id, ar.status, ar.lesson_id
    into v_record
    from public.attendance_records ar
   where ar.id = p_attendance_id;

  if v_record.id is null then
    -- The same refusal a stranger's session gets: a guardian cannot use this to
    -- learn which attendance ids exist.
    raise exception 'attendance_not_found' using errcode = 'P0002';
  end if;

  if not exists (
    select 1
      from public.guardian_links gl
     where gl.guardian_id = v_actor
       and gl.student_id = v_record.student_id
       and gl.revoked_at is null
  ) then
    raise exception 'not_linked' using errcode = '42501';
  end if;

  select l.status into v_lesson_status
    from public.lessons l
   where l.id = v_record.lesson_id;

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
    select 1
      from public.absence_excuses e
     where e.attendance_id = p_attendance_id
       and e.status in ('submitted', 'approved')
  ) then
    raise exception 'excuse_already_submitted' using errcode = '23505';
  end if;

  insert into public.absence_excuses (attendance_id, student_id, guardian_id, reason)
    values (p_attendance_id, v_record.student_id, v_actor, v_reason)
    returning id into v_excuse_id;

  -- Same transaction, after every guard passed: a refused call writes nothing.
  perform public.log_audit_event('guardian.excuse_submit', 'absence_excuse', v_excuse_id, '{}'::jsonb);

  return v_excuse_id;
end;
$$;

comment on function public.submit_absence_excuse(uuid, text) is
  'Stores a guardian''s absence-excuse request for one of their linked student''s recorded absences. Submission only: it does not change attendance.';

revoke all on function public.submit_absence_excuse(uuid, text) from public;
revoke all on function public.submit_absence_excuse(uuid, text) from anon;
grant execute on function public.submit_absence_excuse(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. guardian_absence_excuses
-- ---------------------------------------------------------------------------
create or replace function public.guardian_absence_excuses(p_student_id uuid)
returns table (
  excuse_id uuid,
  attendance_id uuid,
  status text,
  reason text,
  submitted_at timestamptz,
  reviewed_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if not public.is_guardian() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_student_id is null then
    raise exception 'student_required' using errcode = '22023';
  end if;

  if not exists (
    select 1
      from public.guardian_links gl
     where gl.guardian_id = v_actor
       and gl.student_id = p_student_id
       and gl.revoked_at is null
  ) then
    raise exception 'not_linked' using errcode = '42501';
  end if;

  return query
  select e.id, e.attendance_id, e.status, e.reason, e.submitted_at, e.reviewed_at
    from public.absence_excuses e
   where e.student_id = p_student_id
     and e.guardian_id = v_actor
   order by e.submitted_at desc;
end;
$$;

comment on function public.guardian_absence_excuses(uuid) is
  'The caller''s own absence-excuse requests for a linked student. No reviewer note is returned.';

revoke all on function public.guardian_absence_excuses(uuid) from public;
revoke all on function public.guardian_absence_excuses(uuid) from anon;
grant execute on function public.guardian_absence_excuses(uuid) to authenticated;

commit;
