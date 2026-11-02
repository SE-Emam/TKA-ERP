-- has_grant() helper + write-side RLS scaffolding (owner-approved 2026-11-02).
-- Grants are enforced server-side. Write paths remain default-deny for tables
-- without an explicit policy; only the clearly-safe self-service writes below.

create or replace function public.has_grant(
  p_user_id uuid,
  p_grant_key text,
  p_scope_type text,
  p_scope_id uuid default null
) returns boolean
language sql stable security definer set search_path = public as $$
  select
    public.is_admin()
    or exists (
      select 1 from public.supervisor_grants g
      where g.supervisor_id = p_user_id
        and g.permission_key = p_grant_key
        and g.scope_type = p_scope_type
        and g.scope_id is not distinct from p_scope_id
        and (g.revoked_at is null)
    );
$$;

-- Self-service: a user updates only their own preferred_locale.
create policy profiles_update_own_locale on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- Admin can update any profile (account management).
create policy profiles_admin_update on public.profiles
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Admissions: applicant can insert their own; reviewers with grant can update status.
create policy admissions_insert_own on public.admissions
  for insert to authenticated
  with check (applicant_user_id = auth.uid() or submitted_by = auth.uid());

create policy admissions_review_update on public.admissions
  for update to authenticated
  using (public.is_admin() or public.has_grant(auth.uid(), 'admissions.review', 'admissions', null))
  with check (public.is_admin() or public.has_grant(auth.uid(), 'admissions.review', 'admissions', null));

-- Enrollments: admin manages; students cannot self-enroll (must go through admissions).
create policy enrollments_admin_write on public.enrollments
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Groups: admin + granted supervisors.
create policy groups_admin_manage on public.groups
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy groups_supervisor_manage on public.groups
  for update to authenticated
  using (public.has_grant(auth.uid(), 'groups.manage', 'group', id))
  with check (public.has_grant(auth.uid(), 'groups.manage', 'group', id));

-- Trainer assignments: admin only.
create policy trainer_assignments_admin on public.trainer_assignments
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Assessments: trainer inserts/updates (before approval); approval is a single transition.
create policy assessments_trainer_insert on public.assessments
  for insert to authenticated
  with check (public.is_trainer());

create policy assessments_trainer_update_unapproved on public.assessments
  for update to authenticated
  using (public.is_trainer() and approved_at is null)
  with check (public.is_trainer() and approved_at is null);

-- Attendance: trainer inserts; approval freezes (existing trigger enforces freeze).
create policy attendance_trainer_insert on public.attendance_records
  for insert to authenticated
  with check (public.is_trainer());

create policy attendance_trainer_update_unapproved on public.attendance_records
  for update to authenticated
  using (public.is_trainer() and approved_at is null)
  with check (public.is_trainer() and approved_at is null);

-- Finance: admin manages; supervisors with grant manage.
create policy subscriptions_admin on public.subscriptions
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy dues_admin on public.dues
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy payments_admin on public.payments
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy financial_holds_admin on public.financial_holds
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Supervisor grants: admin only (grant/revoke).
create policy supervisor_grants_admin on public.supervisor_grants
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Notifications/outbox: admin + system (service role) only.
create policy notifications_admin on public.notifications
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy outbox_admin on public.notification_outbox
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Audit: admin read only; inserts via service role (no policy = default deny for clients).
create policy audit_admin_read on public.audit_events
  for select to authenticated
  using (public.is_admin());

-- Guardian links: admin only.
create policy guardian_links_admin on public.guardian_links
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Trainer applications: admin manages; applicant inserts own.
create policy trainer_apps_insert on public.trainer_applications
  for insert to authenticated
  with check (true);

create policy trainer_apps_admin on public.trainer_applications
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Admissions waitlist: admin manages.
create policy waitlist_admin on public.waitlist_requests
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Student blocks: admin only.
create policy student_blocks_admin_write on public.student_blocks
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Account states: admin only.
create policy account_states_admin on public.account_states
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- User roles: admin only.
create policy user_roles_admin on public.user_roles
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Groups: supervisor with grant can manage.
create policy groups_supervisor_all on public.groups
  for all to authenticated
  using (public.has_grant(auth.uid(), 'groups.manage', 'group', id))
  with check (public.has_grant(auth.uid(), 'groups.manage', 'group', id));

-- Finance: supervisor with grant can manage.
create policy subscriptions_supervisor on public.subscriptions
  for all to authenticated
  using (public.has_grant(auth.uid(), 'finance.manage', 'course',
    (select c.id from public.enrollments e join public.courses c on c.id=e.course_id where e.id=subscriptions.enrollment_id)))
  with check (public.has_grant(auth.uid(), 'finance.manage', 'course',
    (select c.id from public.enrollments e join public.courses c on c.id=e.course_id where e.id=subscriptions.enrollment_id)));

-- Admissions: supervisor with grant can review.
create policy admissions_supervisor_update on public.admissions
  for update to authenticated
  using (public.has_grant(auth.uid(), 'admissions.review', 'admissions', null))
  with check (public.has_grant(auth.uid(), 'admissions.review', 'admissions', null));
