-- ===========================================================================
-- CERTIFICATE READING FOR THE ADMIN AREA
-- Owner-approved 2026-12-24, relayed by Rodaina. Follows
-- 20261257000000_certificate_series_and_issuance.sql.
-- ===========================================================================
-- Two read functions, both SECURITY DEFINER and both scoped to an
-- administrator or a holder of the certificates.issue grant:
--
--   certificate_candidates()  the assessments that can be issued now, with the
--                             state of any certificate that already exists for
--                             the same student, course and level, so the screen
--                             can show what is ready and what was replaced;
--   certificate_for_print()   the fields the printed certificate carries, in
--                             English, for one certificate number.
--
-- Reading them through functions keeps public.certificates closed to the Data
-- API as it is today, and keeps the level and the printed name coming from the
-- database rather than from the screen.
-- ===========================================================================

begin;

create or replace function public.certificate_candidates()
returns table (
  assessment_id uuid,
  student_id uuid,
  student_name text,
  course_id uuid,
  course_title text,
  level_name text,
  score numeric,
  approved_at timestamptz,
  certificate_id uuid,
  certificate_number text,
  certificate_status text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'not authenticated' using errcode = '28000'; end if;

  if not (
        public.is_admin()
        or public.has_grant(v_actor, 'certificates.issue', 'all', null)
        or exists (
          select 1 from public.supervisor_grants g
           where g.supervisor_id = v_actor
             and g.permission_key = 'certificates.issue'
             and g.revoked_at is null
        )
      ) then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  return query
    select a.id,
           a.student_id,
           p.display_name,
           a.course_id,
           co.title,
           g.level_name,
           a.score,
           a.approved_at,
           c.id,
           c.certificate_number,
           c.status
      from public.assessments a
      join public.groups g on g.id = a.group_id
      join public.courses co on co.id = a.course_id
      join public.profiles p on p.id = a.student_id
      left join public.certificates c
             on c.student_id = a.student_id
            and c.course_id = a.course_id
            and c.level_name = g.level_name
            and c.status in ('issued', 'superseded')
     where a.is_final
       and a.approved_at is not null
       and a.score >= 75
       and private.evaluation_components_problem(a.component_scores, a.components_version) is null
     order by a.approved_at desc nulls last, p.display_name;
end;
$$;

revoke all on function public.certificate_candidates() from public;
grant execute on function public.certificate_candidates() to authenticated;

create or replace function public.certificate_for_print(p_certificate_number text)
returns table (
  certificate_number text,
  printed_name text,
  course_title text,
  level_name text,
  score numeric,
  issued_at timestamptz,
  status text,
  replaced_by_number text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_number text := btrim(coalesce(p_certificate_number, ''));
begin
  if v_actor is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if v_number = '' then raise exception 'certificate number is required' using errcode = '22023'; end if;

  if not (
        public.is_admin()
        or exists (
          select 1 from public.supervisor_grants g
           where g.supervisor_id = v_actor
             and g.permission_key = 'certificates.issue'
             and g.revoked_at is null
        )
      ) then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  return query
    select c.certificate_number,
           c.printed_name,
           co.title,
           c.level_name,
           c.qualifying_assessment_score,
           c.issued_at,
           c.status,
           later.certificate_number
      from public.certificates c
      join public.courses co on co.id = c.course_id
      left join public.certificates later on later.supersedes_id = c.id
     where c.certificate_number = v_number;
end;
$$;

revoke all on function public.certificate_for_print(text) from public;
grant execute on function public.certificate_for_print(text) to authenticated;

commit;
