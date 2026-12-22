-- ===========================================================================
-- Absence-excuse review: who decides, the three-excuse cap, and what approval
-- touches. Owner decisions 1, 2 and 3, approved 2026-12-22 (02:58).
-- Prepare-only: delivered as a patch, NOT applied to the hosted project.
-- ===========================================================================
-- Decision 1 - who reviews
--   A supervisor holding `attendance.approve` on the lesson's group or on the
--   group's course, or the `all` grant; the administrator always. This is the
--   same authorization `approve_lesson_attendance` applies, so an excuse and the
--   attendance sheet it belongs to cannot be reviewed by different audiences.
--
-- Decision 2 - the cap of three
--   The cap is on APPROVED excuses, per student per group. Submissions stay
--   uncapped (a request is not a right), and the fourth approval is refused.
--   `record_attendance` keeps its own cap on excused attendance rows; the two
--   counts answer different questions and are deliberately not merged here.
--
-- Decision 3 - what approval touches
--   Nothing but the excuse row. `attendance_records` keeps the status the
--   trainer recorded (`absent`), and a report that counts approved excuses
--   reads this table. Approval never rewrites a frozen attendance record.
--
-- Not decided here, and named in the report: whether the guardian is emailed
-- (decision 4, wave 3), the retention of the reason text (decision 5, wave 3).
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. review_absence_excuse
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
begin
  if v_actor is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if p_decision is null or p_decision not in ('approved', 'rejected') then
    raise exception 'invalid_decision' using errcode = '22023';
  end if;

  select e.id, e.attendance_id, e.student_id, e.status, ar.group_id
    into v_excuse
    from public.absence_excuses e
    join public.attendance_records ar on ar.id = e.attendance_id
   where e.id = p_excuse_id;

  if v_excuse.id is null then
    raise exception 'excuse_not_found' using errcode = 'P0002';
  end if;

  v_group_id := v_excuse.group_id;

  select g.course_id into v_course_id from public.groups g where g.id = v_group_id;

  -- Decision 1: the same audience that may approve this group's attendance.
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
    -- A decision is final: an approved or rejected request is not re-decided
    -- through this function. Reopening one is a separate, audited act.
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

  -- Decision 3: attendance_records is not touched here, by design.
  perform public.log_audit_event('guardian.excuse_review', 'absence_excuse', p_excuse_id, '{}'::jsonb);
end;
$$;

comment on function public.review_absence_excuse(uuid, text, text) is
  'Records an approval or rejection on an absence-excuse request. The cap of three approved excuses per student per group is enforced at approval. Attendance rows are never changed.';

revoke all on function public.review_absence_excuse(uuid, text, text) from public;
revoke all on function public.review_absence_excuse(uuid, text, text) from anon;
grant execute on function public.review_absence_excuse(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. supervisor_absence_excuses - the review queue, scoped to the caller
-- ---------------------------------------------------------------------------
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
    -- A name is only returned to a reviewer who may already read this course's
    -- students; otherwise the desk shows the student code, exactly as before.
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

comment on function public.supervisor_absence_excuses(text) is
  'The absence-excuse review queue, limited to the caller''s attendance.approve scope. The reason text is returned only inside that scope; the student name only with students.read on the course.';

revoke all on function public.supervisor_absence_excuses(text) from public;
revoke all on function public.supervisor_absence_excuses(text) from anon;
grant execute on function public.supervisor_absence_excuses(text) to authenticated;

commit;
