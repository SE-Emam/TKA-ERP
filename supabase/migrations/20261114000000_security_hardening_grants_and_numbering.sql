-- ===========================================================================
-- SECURITY HARDENING (architecture review 2026-11-06, findings V3 / V4)
-- ===========================================================================
-- V3: public.has_grant accepted ANY user id from any signed-in caller, so a
--     student could probe whether an arbitrary account holds a grant. RLS
--     always passes auth.uid(), so no privilege escalation existed, but the
--     function was an unnecessary enumeration surface. It now refuses ids
--     that are neither the caller nor queried by an admin.
--
-- V4: public.issue_certificate generated a local 'CERT-xxxxxxxxxxxx' number.
--     OWNER DECISION (2026-11-06): certificate numbers are issued
--     automatically by Google Sheets. The platform must never mint a
--     parallel number, so the function now requires the number produced by
--     the Sheets integration and validates it instead of inventing one.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- V3 — has_grant: only the caller's own id, unless the caller is an admin.
-- ---------------------------------------------------------------------------
create or replace function public.has_grant(
  p_user_id uuid,
  p_grant_key text,
  p_scope_type text,
  p_scope_id uuid default null
) returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  -- An authenticated user may only test their own grants. Admins may test
  -- anyone's (the admin console lists effective permissions).
  if p_user_id is distinct from auth.uid() and not public.is_admin() then
    raise exception 'not authorized to query grants of another user'
      using errcode = '42501';
  end if;

  return
    public.is_admin()
    or exists (
      select 1 from public.supervisor_grants g
       where g.supervisor_id = p_user_id
         and g.permission_key = p_grant_key
         and g.scope_type = p_scope_type
         and g.scope_id is not distinct from p_scope_id
         and g.revoked_at is null
    );
end;
$$;

revoke all on function public.has_grant(uuid, text, text, uuid) from public;
grant execute on function public.has_grant(uuid, text, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- V4 — issue_certificate: accept the Google-issued number, never generate one.
-- ---------------------------------------------------------------------------
create or replace function public.issue_certificate(
  p_assessment_id uuid,
  p_issued_by uuid,
  p_certificate_number text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_issued_by uuid := coalesce(p_issued_by, auth.uid());
  v_number text := btrim(coalesce(p_certificate_number, ''));
  v_assessment record;
  v_existing uuid;
  v_cert_id uuid;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;

  if v_number = '' then
    raise exception 'certificate number is required (issued by Google Sheets)';
  end if;
  if length(v_number) > 64 then
    raise exception 'certificate number too long';
  end if;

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
    v_number,
    now(),
    v_assessment.score, v_assessment.is_final,
    'issue:' || v_assessment.id::text, v_issued_by
  )
  returning id into v_cert_id;

  return v_cert_id;
end;
$$;

-- The 2-argument overload minted numbers locally; retire it so no caller can
-- reach the old behaviour.
revoke all on function public.issue_certificate(uuid, uuid) from public, authenticated;
drop function if exists public.issue_certificate(uuid, uuid);

revoke all on function public.issue_certificate(uuid, uuid, text) from public;
grant execute on function public.issue_certificate(uuid, uuid, text) to authenticated;

commit;
