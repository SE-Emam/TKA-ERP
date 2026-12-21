-- ===========================================================================
-- Supervisor group scope for students and enrollments
-- Decision S-1, option 3 (join through the active membership).
-- ===========================================================================
-- Defect: a supervisor whose students.view grant is recorded against a group
-- saw no student at all. The data already links a student to a group through
-- group_memberships; the gap was that list_supervisor_enrollments() and the
-- enrollments policy accepted only `all` or `course` scope, so a group-scoped
-- grant matched nothing. The RPC then raised `not authorized`, the list came
-- back empty, and the page showed the restricted notice and the empty state
-- from the same empty result.
--
-- This migration teaches both read paths the group scope, resolved through the
-- enrollment's ACTIVE membership, and lets the administrator create such a
-- grant. A narrow grant still never widens: a group grant opens only the
-- students currently placed in that group, and nothing from another group or
-- another course. Unplaced students stay outside a group grant by design; they
-- need a course-scoped students.view or an administrator.
--
-- Owner decision required: docs/supervisor-grant-matrix.md records
-- students.view / enrollments.view / enrollments.manage as course/all. The
-- amendment that adds the group scope is a separate change and is the owner's
-- to approve, not this migration's to assume.
--
-- No table is altered, no row is rewritten, and writes stay RPC-only.

-- ---------------------------------------------------------------------------
-- 1. Does the caller hold p_grant_key on the group that currently holds this
--    enrollment? SECURITY DEFINER for the same reason has_group_grant is: the
--    enrollments policy must not recurse through group_memberships' own policy,
--    while has_grant still enforces identity and scope.
-- ---------------------------------------------------------------------------
create or replace function public.has_enrollment_group_grant(
  p_enrollment_id uuid,
  p_grant_key text
) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.group_memberships m
    join public.groups g on g.id = m.group_id
    where m.enrollment_id = p_enrollment_id
      and m.ended_at is null
      and (
        public.has_grant(auth.uid(), p_grant_key, 'group', g.id)
        or public.has_grant(auth.uid(), p_grant_key, 'course', g.course_id)
      )
  );
$$;

revoke all on function public.has_enrollment_group_grant(uuid, text) from public;
grant execute on function public.has_enrollment_group_grant(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Read surface: enrollments with student, course and current group.
--    Unchanged shape; the gate and the row filter now also accept a grant that
--    covers the enrollment's active group.
-- ---------------------------------------------------------------------------
create or replace function public.list_supervisor_enrollments()
returns table (
  enrollment_id uuid,
  student_id uuid,
  student_name text,
  course_id uuid,
  course_title text,
  status public.enrollment_status,
  started_at timestamptz,
  group_id uuid,
  group_code text,
  membership_id uuid
)
language plpgsql stable security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'not authenticated'; end if;

  if not (
    public.is_admin()
    or exists (
      select 1 from public.supervisor_grants g
      where g.supervisor_id = v_actor
        and g.revoked_at is null
        and g.permission_key in ('students.view', 'enrollments.view', 'enrollments.manage')
        and (
          g.scope_type = 'all'
          or g.scope_type = 'course'
          or g.scope_type = 'group'
        )
    )
  ) then
    raise exception 'not authorized: students.view or enrollments.* grant required';
  end if;

  return query
    select
      e.id,
      e.student_id,
      coalesce(p.display_name, e.student_id::text),
      e.course_id,
      c.title,
      e.status,
      e.started_at,
      gm.group_id,
      gr.code,
      gm.id
    from public.enrollments e
    join public.courses c on c.id = e.course_id
    left join public.profiles p on p.id = e.student_id
    left join lateral (
      select m.id, m.group_id
      from public.group_memberships m
      where m.enrollment_id = e.id and m.ended_at is null
      order by m.started_at desc
      limit 1
    ) gm on true
    left join public.groups gr on gr.id = gm.group_id
    where public.is_admin()
       or public.has_grant(v_actor, 'students.view', 'course', e.course_id)
       or public.has_grant(v_actor, 'enrollments.view', 'course', e.course_id)
       or public.has_grant(v_actor, 'enrollments.manage', 'course', e.course_id)
       or public.has_enrollment_group_grant(e.id, 'students.view')
       or public.has_enrollment_group_grant(e.id, 'enrollments.view')
       or public.has_enrollment_group_grant(e.id, 'enrollments.manage')
    order by c.title, coalesce(p.display_name, e.student_id::text);
end $$;

revoke all on function public.list_supervisor_enrollments() from public;
grant execute on function public.list_supervisor_enrollments() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Read policy: defense in depth for direct PostgREST reads, same rule as
--    the RPC. Writes remain RPC-only.
-- ---------------------------------------------------------------------------
drop policy if exists enrollments_supervisor_ops_read on public.enrollments;
create policy enrollments_supervisor_ops_read on public.enrollments
  for select to authenticated
  using (
    public.has_grant(auth.uid(), 'enrollments.view', 'course', course_id)
    or public.has_grant(auth.uid(), 'enrollments.manage', 'course', course_id)
    or public.has_grant(auth.uid(), 'students.view', 'course', course_id)
    or public.has_enrollment_group_grant(enrollments.id, 'enrollments.view')
    or public.has_enrollment_group_grant(enrollments.id, 'enrollments.manage')
    or public.has_enrollment_group_grant(enrollments.id, 'students.view')
  );

-- ---------------------------------------------------------------------------
-- 4. Grant allowlist: the three keys now accept a group scope, and a
--    group-scoped row must point at a real group. A grant that matches nothing
--    is exactly the failure this change exists to close, so the server refuses
--    to create one.
-- ---------------------------------------------------------------------------
create or replace function public.admin_grant_supervisor_permission(
  p_supervisor_id uuid,
  p_permission_key text,
  p_scope_type text,
  p_scope_id uuid default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_grant_id uuid;
  v_scope_ok boolean := false;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if not public.is_admin() then raise exception 'not authorized: admin only'; end if;
  if p_permission_key not in (
    'admissions.review', 'groups.view', 'groups.manage', 'trainers.view', 'trainers.manage',
    'finance.view', 'finance.manage', 'operations.view', 'archive.view', 'reports.view',
    'permissions.view', 'courses.manage', 'courses.view', 'attendance.approve', 'students.view',
    'enrollments.view', 'enrollments.manage'
  ) then raise exception 'invalid_grant_key: unapproved grant key %', p_permission_key; end if;
  if p_scope_type is null or p_scope_type not in ('all', 'course', 'group', 'admissions', 'trainer') then raise exception 'invalid_scope_type'; end if;
  if p_scope_type in ('course', 'group', 'trainer') and p_scope_id is null then raise exception 'scope_id_required'; end if;
  if p_scope_type in ('all', 'admissions') and p_scope_id is not null then raise exception 'scope_id_forbidden'; end if;
  v_scope_ok := case
    when p_permission_key = 'admissions.review' then p_scope_type = 'admissions'
    when p_permission_key in ('groups.view', 'groups.manage') then p_scope_type in ('all', 'course', 'group')
    when p_permission_key = 'trainers.view' then p_scope_type in ('all', 'trainer')
    when p_permission_key = 'attendance.approve' then p_scope_type in ('all', 'course', 'group')
    when p_permission_key in ('finance.view', 'finance.manage') then p_scope_type in ('all', 'course')
    when p_permission_key in ('students.view', 'enrollments.view', 'enrollments.manage') then p_scope_type in ('all', 'course', 'group')
    else p_scope_type = 'all'
  end;
  if not v_scope_ok then raise exception 'invalid_scope_for_key: % does not support % scope', p_permission_key, p_scope_type; end if;
  if p_scope_type = 'group' and not exists (select 1 from public.groups where id = p_scope_id) then
    raise exception 'scope_not_found: group % does not exist', p_scope_id;
  end if;
  if not exists (select 1 from public.user_roles where user_id = p_supervisor_id and role = 'supervisor' and revoked_at is null) then
    insert into public.user_roles (user_id, role, granted_by) values (p_supervisor_id, 'supervisor', v_actor) on conflict do nothing;
  end if;
  update public.supervisor_grants set revoked_at = now()
   where supervisor_id = p_supervisor_id and permission_key = p_permission_key
     and scope_type = p_scope_type and scope_id is not distinct from p_scope_id and revoked_at is null;
  insert into public.supervisor_grants (supervisor_id, permission_key, scope_type, scope_id, granted_by)
  values (p_supervisor_id, p_permission_key, p_scope_type, p_scope_id, v_actor) returning id into v_grant_id;
  perform public.log_audit_event('supervisor.grant_create', 'supervisor_grant', v_grant_id, '{}'::jsonb);
  return v_grant_id;
end;
$$;

revoke all on function public.admin_grant_supervisor_permission(uuid, text, text, uuid) from public;
grant execute on function public.admin_grant_supervisor_permission(uuid, text, text, uuid) to authenticated;
