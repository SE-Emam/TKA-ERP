-- ===========================================================================
-- Guardian decision 12, approved 2026-12-22 (02:58)
-- Prepare-only: delivered as a patch, NOT applied to the hosted project.
-- ===========================================================================
-- Decision 12 - every scheduled session has a number in its group
--   The guardian desk and the review queue derived "Session N" on the fly by
--   counting lessons. The number is now stored on the lesson, so it is the same
--   number everywhere, it survives a read, and a cancelled session keeps its
--   place in the sequence and is shown as cancelled instead of vanishing.
--
--   Numbering rule: within a group, lessons that have a date are numbered by
--   (starts_at, id). A lesson with no date has no number. Cancelled lessons are
--   numbered like any other, because the number describes the plan, not the
--   outcome.
--
--   WHAT THIS MIGRATION CHANGES IN EXISTING DATA - read before applying
--   ------------------------------------------------------------------
--   STEP 2 below REWRITES the number of every existing dated lesson so the
--   sequence is chronological. For a group whose lessons were all created in
--   date order nothing visible changes. For a group where a lesson was inserted
--   out of order, or where a session was cancelled and later sessions were
--   created, the displayed numbers can move by one or more positions.
--   Whether renumbering historical sessions is acceptable is still the owner's
--   call (named as open on 2026-12-22). So:
--     * the renumbering is a callable function, `backfill_lesson_session_numbers`,
--       and it defaults to a dry run;
--     * STEP 2 is a separate, clearly marked step at the end of this file, not
--       part of the column definition, so it can be removed or run dry first;
--     * nothing else in the file depends on it having run: the reads fall back
--       to the derived number when the stored one is null.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- STEP 1 - the column, the index and the numbering rule for new lessons
-- ---------------------------------------------------------------------------
alter table public.lessons add column if not exists session_number integer;
alter table public.lessons drop constraint if exists lessons_session_number_positive;
alter table public.lessons
  add constraint lessons_session_number_positive check (session_number is null or session_number > 0);

create unique index if not exists lessons_group_session_number_unique
  on public.lessons(group_id, session_number)
  where session_number is not null;

comment on column public.lessons.session_number is
  'Chronological place of the session inside its group (decision 12, 2026-12-22). A cancelled lesson keeps its number.';

create or replace function private.assign_lesson_session_number()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- A new session APPENDS to its group's sequence. It cannot claim a position
  -- in the middle without moving every later session, and a trigger that did
  -- that would rewrite history on every insert. Restoring chronological order
  -- after a back-dated insert is the job of backfill_lesson_session_numbers,
  -- which is dry by default.
  if new.session_number is null and new.starts_at is not null then
    select coalesce(max(l.session_number), 0) + 1
      into new.session_number
      from public.lessons l
     where l.group_id = new.group_id;
  end if;
  return new;
end;
$$;

revoke all on function private.assign_lesson_session_number() from public;

drop trigger if exists lessons_assign_session_number on public.lessons;
create trigger lessons_assign_session_number
  before insert on public.lessons
  for each row execute function private.assign_lesson_session_number();

-- ---------------------------------------------------------------------------
-- STEP 1b - the callable renumbering, dry by default
-- ---------------------------------------------------------------------------
create or replace function public.backfill_lesson_session_numbers(
  p_group_id uuid default null,
  p_dry_run boolean default true
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_changed integer := 0;
begin
  if not (public.is_admin() or auth.uid() is null) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  with numbered as (
    select l.id,
           row_number() over (partition by l.group_id order by l.starts_at, l.id)::integer as position,
           l.session_number as current_number
      from public.lessons l
     where l.starts_at is not null
       and (p_group_id is null or l.group_id = p_group_id)
  ),
  changed as (
    select id, position from numbered where current_number is distinct from position
  )
  select count(*)::integer into v_changed from changed;

  if p_dry_run or v_changed = 0 then
    return v_changed;
  end if;

  -- Two passes so the unique index never sees a duplicate mid-update.
  update public.lessons l
     set session_number = null
   where l.starts_at is not null
     and (p_group_id is null or l.group_id = p_group_id);

  with numbered as (
    select l.id,
           row_number() over (partition by l.group_id order by l.starts_at, l.id)::integer as position
      from public.lessons l
     where l.starts_at is not null
       and (p_group_id is null or l.group_id = p_group_id)
  )
  update public.lessons l
     set session_number = n.position
    from numbered n
   where l.id = n.id;

  return v_changed;
end;
$$;

comment on function public.backfill_lesson_session_numbers(uuid, boolean) is
  'Renumbers existing dated lessons chronologically per group. Dry run by default. Rewrites historical numbers, which is still an open owner decision (2026-12-22).';

revoke all on function public.backfill_lesson_session_numbers(uuid, boolean) from public;
revoke all on function public.backfill_lesson_session_numbers(uuid, boolean) from anon, authenticated;
grant execute on function public.backfill_lesson_session_numbers(uuid, boolean) to service_role;

-- ---------------------------------------------------------------------------
-- STEP 1c - the reads use the stored number, falling back to the derived one
-- ---------------------------------------------------------------------------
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
    select 1 from public.guardian_links gl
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
    coalesce(
      l.session_number,
      case
        when l.starts_at is null then null
        else (
          select count(*)::integer
            from public.lessons l2
           where l2.group_id = l.group_id
             and l2.starts_at is not null
             and (l2.starts_at, l2.id) <= (l.starts_at, l.id)
        )
      end
    ),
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

revoke all on function public.guardian_attendance(uuid) from public;
revoke all on function public.guardian_attendance(uuid) from anon;
grant execute on function public.guardian_attendance(uuid) to authenticated;

create or replace function public.supervisor_absence_excuses(p_status text default 'submitted')
returns table (
  excuse_id uuid,
  status text,
  reason text,
  submitted_at timestamptz,
  reviewed_at timestamptz,
  review_note text,
  student_id uuid,
  student_display_name text,
  group_id uuid,
  group_code text,
  course_id uuid,
  course_title text,
  lesson_starts_at timestamptz,
  session_number integer,
  attendance_status text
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

  if not (public.is_admin() or public.is_supervisor()) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  return query
  select
    e.id,
    e.status,
    e.reason,
    e.submitted_at,
    e.reviewed_at,
    e.review_note,
    e.student_id,
    case
      when public.is_admin() or public.has_grant(v_actor, 'students.read', 'course', g.course_id)
        then p.display_name
      else null
    end,
    g.id,
    g.code,
    c.id,
    c.title,
    l.starts_at,
    coalesce(
      l.session_number,
      case
        when l.starts_at is null then null
        else (
          select count(*)::integer
            from public.lessons l2
           where l2.group_id = l.group_id
             and l2.starts_at is not null
             and (l2.starts_at, l2.id) <= (l.starts_at, l.id)
        )
      end
    ),
    ar.status::text
  from public.absence_excuses e
  join public.attendance_records ar on ar.id = e.attendance_id
  join public.lessons l on l.id = ar.lesson_id
  join public.groups g on g.id = ar.group_id
  join public.courses c on c.id = g.course_id
  left join public.profiles p on p.id = e.student_id
  where (p_status is null or p_status = 'all' or e.status = p_status)
    and (
      public.is_admin()
      or (
        public.is_supervisor()
        and (
          public.has_grant(v_actor, 'attendance.approve', 'group', g.id)
          or public.has_grant(v_actor, 'attendance.approve', 'course', g.course_id)
        )
      )
    )
  order by e.submitted_at asc;
end;
$$;

revoke all on function public.supervisor_absence_excuses(text) from public;
revoke all on function public.supervisor_absence_excuses(text) from anon;
grant execute on function public.supervisor_absence_excuses(text) to authenticated;

-- ---------------------------------------------------------------------------
-- STEP 2 - BACKFILL: this REWRITES existing session numbers (see the header)
--   Inspect first with:
--     select public.backfill_lesson_session_numbers(null, true);
--   The call below runs it for real, once, for every group.
-- ---------------------------------------------------------------------------
do $$
declare
  v_changed integer;
begin
  v_changed := public.backfill_lesson_session_numbers(null, false);
  raise notice 'session numbers assigned or corrected: %', v_changed;
end $$;

commit;
