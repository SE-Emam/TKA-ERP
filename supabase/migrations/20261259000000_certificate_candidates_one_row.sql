-- Keep the issuance list to one row per student, course and level. A current
-- certificate occupies that row; superseded certificates remain history and do
-- not create extra rows or issuance opportunities.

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
    select distinct on (a.student_id, a.course_id, g.level_name)
           a.id,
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
      left join lateral (
        select current_certificate.id,
               current_certificate.qualifying_assessment_id,
               current_certificate.certificate_number,
               current_certificate.status,
               current_certificate.issued_at
          from public.certificates current_certificate
         where current_certificate.student_id = a.student_id
           and current_certificate.course_id = a.course_id
           and current_certificate.level_name = g.level_name
           and current_certificate.status = 'issued'
         order by current_certificate.issued_at desc nulls last, current_certificate.id
         limit 1
      ) c on true
     where a.is_final
       and a.approved_at is not null
       and a.score >= 75
       and private.evaluation_components_problem(a.component_scores, a.components_version) is null
     order by a.student_id,
              a.course_id,
              g.level_name,
              case when c.id is not null and c.qualifying_assessment_id = a.id then 0 else 1 end,
              a.approved_at desc nulls last,
              a.id;
end;
$$;

revoke all on function public.certificate_candidates() from public;
grant execute on function public.certificate_candidates() to authenticated;

commit;
