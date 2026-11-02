-- Certificates eligibility + RLS + issuance RPCs (finding 7 closure).
-- Additive migration; does not alter other tables beyond certificates policies/triggers.

-- 1. Trigger enforcing that the referenced assessment is approved, final, score>=75.
create or replace function private.verify_certificate_assessment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_approved_at timestamptz;
  v_score numeric(5,2);
  v_is_final boolean;
begin
  select a.approved_at, a.score, a.is_final
    into v_approved_at, v_score, v_is_final
    from public.assessments a
    where a.id = new.qualifying_assessment_id;

  if not found then
    raise exception 'certificate assessment not found' using errcode = '23503';
  end if;
  if v_approved_at is null then
    raise exception 'certificate assessment not approved' using errcode = '23514';
  end if;
  if v_is_final is not true then
    raise exception 'certificate assessment not final' using errcode = '23514';
  end if;
  if v_score < 75 then
    raise exception 'certificate assessment score below 75' using errcode = '23514';
  end if;
  if new.qualifying_assessment_score is distinct from v_score then
    raise exception 'certificate assessment score mismatch' using errcode = '23514';
  end if;
  if new.qualifying_assessment_is_final is distinct from v_is_final then
    raise exception 'certificate assessment is_final mismatch' using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function private.verify_certificate_assessment() from public;

drop trigger if exists certificates_verify_assessment on public.certificates;
create trigger certificates_verify_assessment
  before insert or update on public.certificates
  for each row execute function private.verify_certificate_assessment();

-- 2. RLS policies for certificates.
alter table public.certificates enable row level security;
alter table public.certificates force row level security;

drop policy if exists certificates_admin_read on public.certificates;
create policy certificates_admin_read on public.certificates
  for select to authenticated
  using (public.is_admin());

drop policy if exists certificates_supervisor_manage on public.certificates;
create policy certificates_supervisor_manage on public.certificates
  for all to authenticated
  using (
    public.has_grant(auth.uid(), 'certificates.issue', 'all', null)
    or public.has_grant(auth.uid(), 'certificates.issue', 'course', course_id)
  )
  with check (
    public.has_grant(auth.uid(), 'certificates.issue', 'all', null)
    or public.has_grant(auth.uid(), 'certificates.issue', 'course', course_id)
  );

-- 3. issue_certificate RPC
create or replace function public.issue_certificate(
  p_assessment_id uuid,
  p_issued_by uuid
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_issued_by uuid := coalesce(p_issued_by, auth.uid());
  v_assessment record;
  v_existing uuid;
  v_cert_id uuid;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;

  select a.id, a.student_id, a.course_id, a.enrollment_id, a.score, a.is_final, a.approved_at
    into v_assessment
    from public.assessments a
    where a.id = p_assessment_id;

  if not found then raise exception 'assessment not found'; end if;
  if v_assessment.approved_at is null then raise exception 'assessment not approved'; end if;
  if v_assessment.is_final is not true then raise exception 'assessment not final'; end if;
  if v_assessment.score < 75 then raise exception 'assessment score below 75'; end if;

  if not (
        public.is_admin()
        or public.has_grant(v_actor, 'certificates.issue', 'all', null)
        or public.has_grant(v_actor, 'certificates.issue', 'course', v_assessment.course_id)
      ) then
    raise exception 'not authorized';
  end if;

  select c.id into v_existing
    from public.certificates c
    where c.student_id = v_assessment.student_id
      and c.course_id = v_assessment.course_id;
  if v_existing is not null then
    raise exception 'certificate already issued for student/course';
  end if;

  insert into public.certificates (
    student_id, enrollment_id, qualifying_assessment_id, course_id,
    certificate_number, issued_at,
    qualifying_assessment_score, qualifying_assessment_is_final,
    idempotency_key, issued_by
  ) values (
    v_assessment.student_id, v_assessment.enrollment_id, v_assessment.id, v_assessment.course_id,
    'CERT-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
    now(),
    v_assessment.score, v_assessment.is_final,
    'issue:' || v_assessment.id::text, v_issued_by
  )
  returning id into v_cert_id;

  return v_cert_id;
end;
$$;

revoke all on function public.issue_certificate(uuid, uuid) from public;
grant execute on function public.issue_certificate(uuid, uuid) to authenticated;

-- 4. issue_certificates_for_group RPC
create or replace function public.issue_certificates_for_group(p_group_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_course_id uuid;
  v_issued int := 0;
  v_skipped int := 0;
  rec record;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;

  select g.course_id into v_course_id
    from public.groups g
    where g.id = p_group_id;
  if v_course_id is null then raise exception 'group not found'; end if;

  if not (
        public.is_admin()
        or public.has_grant(v_actor, 'certificates.issue', 'all', null)
        or public.has_grant(v_actor, 'certificates.issue', 'course', v_course_id)
      ) then
    raise exception 'not authorized';
  end if;

  for rec in
    select a.id as assessment_id, a.student_id, a.course_id
      from public.assessments a
      where a.group_id = p_group_id
        and a.approved_at is not null
        and a.is_final = true
        and a.score >= 75
  loop
    if exists (
          select 1 from public.certificates c
          where c.student_id = rec.student_id
            and c.course_id = rec.course_id
        ) then
      v_skipped := v_skipped + 1;
    else
      perform public.issue_certificate(rec.assessment_id, v_actor);
      v_issued := v_issued + 1;
    end if;
  end loop;

  return jsonb_build_object('issued', v_issued, 'skipped', v_skipped);
end;
$$;

revoke all on function public.issue_certificates_for_group(uuid) from public;
grant execute on function public.issue_certificates_for_group(uuid) to authenticated;

-- 5. public_certificate_lookup RPC (limited fields, no PII beyond name/course/score/date)
create or replace function public.public_certificate_lookup(p_certificate_number text)
returns table (
  certificate_number text,
  issued_at timestamptz,
  student_name text,
  course_name text,
  score numeric
)
language sql
security definer
set search_path = public
as $$
  select c.certificate_number,
         c.issued_at,
         p.display_name as student_name,
         co.title as course_name,
         c.qualifying_assessment_score as score
    from public.certificates c
    join public.profiles p on p.id = c.student_id
    join public.courses co on co.id = c.course_id
   where c.certificate_number = p_certificate_number;
$$;

revoke all on function public.public_certificate_lookup(text) from public;
grant execute on function public.public_certificate_lookup(text) to anon;
grant execute on function public.public_certificate_lookup(text) to authenticated;
