-- ===========================================================================
-- Guardian attendance read: the linked student's own sessions, nothing else
-- Item 1a of the owner's request of 2026-12-21 (guardian attendance + excuses).
-- Prepare-only: this file is delivered as a patch and is NOT applied to the
-- hosted project. Nothing here changes an existing table, policy or grant.
-- ===========================================================================
-- Why a function and not a read policy
-- ------------------------------------
-- The guardian desk needs the student's attendance joined to the lesson date,
-- the group code and the course title. Three obstacles:
--
--   * there is no guardian read policy on `attendance_records` at all, so a
--     guardian reads zero rows today (tests/rls/guardian-attendance-visibility);
--   * `lessons` has no guardian policy either, so the lesson date and the group
--     code are unreachable from a guardian token. Opening `lessons` and `groups`
--     to guardians would also hand out the schedule of every group the student
--     belongs to, and would put the room link (now a group column, reachable
--     only through `get_group_meeting_link`) one policy mistake away from a
--     broad read;
--   * `attendance_records.excuse_reason` is the trainer's free-text note. A
--     table-level select policy exposes it; column privileges cannot hide it
--     from the guardian alone, because the trainer is `authenticated` too.
--
-- A SECURITY DEFINER function with an explicit check answers all three: it
-- returns exactly the columns the desk renders, keeps the trainer's note and
-- the meeting link out of the guardian's reach, and adds no table access.
--
-- Who may call it
-- ---------------
--   * an authenticated session;
--   * an active `guardian` role (`public.is_guardian()`, which already ignores
--     a revoked role row);
--   * an ACTIVE guardian link to the requested student. A revoked link reads
--     nothing here, the same rule migration 20261234000000 applied to links,
--     enrollments and assessments.
--
-- A refused call raises the same `not_linked` error for "no such student" and
-- for "not your student", so the function cannot be used to probe which
-- student ids exist.
--
-- What it deliberately does not return
-- ------------------------------------
--   * `lessons.trainer_assignment_id`, and anything from `groups` beyond the
--     code and level (the meeting link columns are revoked from `authenticated`
--     since migration 20261201000000 and stay reachable only through
--     `get_group_meeting_link`, which already covers linked guardians by
--     design);
--   * `attendance_records.excuse_reason` (only a boolean that an excuse is on
--     file) and `attendance_records.membership_id`, `submitted_by`;
--   * the student's display name. `profiles` has no guardian read policy, and
--     exposing a name is a privacy decision for the owner, not a code choice.
--
-- Open decisions this function does not settle (see the decisions file):
-- how far back a guardian may read, whether a guardian may hold more than one
-- active link (the schema allows one today), and whether the student's name is
-- shown. The function reads the whole history of the linked student and leaves
-- names alone; changing either is a filter, not a redesign.
-- ===========================================================================

begin;

create or replace function public.guardian_attendance(p_student_id uuid)
returns table (
  attendance_id uuid,
  student_id uuid,
  lesson_id uuid,
  lesson_starts_at timestamptz,
  lesson_status text,
  session_number integer,
  course_title text,
  group_code text,
  level_name text,
  attendance_status text,
  approved_at timestamptz,
  submitted_at timestamptz,
  has_excuse_on_file boolean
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
  select
    ar.id,
    ar.student_id,
    ar.lesson_id,
    l.starts_at,
    l.status,
    -- The session number is the lesson's place in its group's dated schedule.
    -- A lesson without a date has no place in that order and gets no number.
    case
      when l.starts_at is null then null
      else (
        select count(*)::integer
          from public.lessons l2
         where l2.group_id = l.group_id
           and l2.starts_at is not null
           and (l2.starts_at, l2.id) <= (l.starts_at, l.id)
      )
    end,
    c.title,
    g.code,
    g.level_name,
    ar.status::text,
    ar.approved_at,
    ar.submitted_at,
    (ar.excuse_reason is not null or ar.excused_before_lesson)
  from public.attendance_records ar
  join public.lessons l on l.id = ar.lesson_id
  join public.groups g on g.id = ar.group_id
  join public.courses c on c.id = g.course_id
  where ar.student_id = p_student_id
  order by l.starts_at desc nulls last, ar.submitted_at desc;
end;
$$;

comment on function public.guardian_attendance(uuid) is
  'Reads one linked student''s attendance for the guardian desk. Requires an active guardian role and an active guardian link; returns no meeting link and no trainer free text.';

revoke all on function public.guardian_attendance(uuid) from public;
revoke all on function public.guardian_attendance(uuid) from anon;
grant execute on function public.guardian_attendance(uuid) to authenticated;

commit;
