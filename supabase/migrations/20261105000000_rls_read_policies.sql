-- RLS read policies (synthetic-data testing phase).
-- Scope: read paths only. Write paths remain default-deny until RPCs/triggers
-- are approved (15-agent-execution-plan §5). Supervisor grant semantics follow
-- the current schema (scope_id NULL = domain-wide for admissions).

-- Helper predicates (security definer, stable).
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'admin');
$$;

create or replace function public.is_supervisor() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'supervisor');
$$;

create or replace function public.is_trainer() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'trainer');
$$;

create or replace function public.is_guardian() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'guardian');
$$;

-- Enable + force RLS on all (idempotent).
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname='public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;

-- Public catalog
drop policy if exists programs_public_read on public.programs; create policy programs_public_read on public.programs for select to anon, authenticated
  using (published = true);
drop policy if exists courses_public_read on public.courses; create policy courses_public_read on public.courses for select to anon, authenticated
  using (published = true);

-- Own profile / roles / account state
drop policy if exists profiles_select_own on public.profiles; create policy profiles_select_own on public.profiles for select to authenticated
  using (id = auth.uid());
drop policy if exists user_roles_select_own on public.user_roles; create policy user_roles_select_own on public.user_roles for select to authenticated
  using (user_id = auth.uid());
drop policy if exists account_states_select_own on public.account_states; create policy account_states_select_own on public.account_states for select to authenticated
  using (user_id = auth.uid());

-- Admin reads everything
drop policy if exists admin_all_profiles on public.profiles; create policy admin_all_profiles on public.profiles for select to authenticated
  using (public.is_admin());
drop policy if exists admin_all_user_roles on public.user_roles; create policy admin_all_user_roles on public.user_roles for select to authenticated
  using (public.is_admin());
drop policy if exists admin_all_account_states on public.account_states; create policy admin_all_account_states on public.account_states for select to authenticated
  using (public.is_admin());

-- Student own enrollments/assessments/attendance
drop policy if exists enrollments_student_read on public.enrollments; create policy enrollments_student_read on public.enrollments for select to authenticated
  using (student_id = auth.uid());
drop policy if exists assessments_student_read on public.assessments; create policy assessments_student_read on public.assessments for select to authenticated
  using (student_id = auth.uid());
drop policy if exists attendance_student_read on public.attendance_records; create policy attendance_student_read on public.attendance_records for select to authenticated
  using (student_id = auth.uid());

-- Trainer: assigned groups/memberships/assessments/attendance
drop policy if exists groups_trainer_read on public.groups; create policy groups_trainer_read on public.groups for select to authenticated
  using (public.is_trainer() and exists (
    select 1 from public.trainer_assignments ta where ta.trainer_id = auth.uid() and ta.group_id = groups.id));
drop policy if exists group_memberships_trainer_read on public.group_memberships; create policy group_memberships_trainer_read on public.group_memberships for select to authenticated
  using (public.is_trainer() and exists (
    select 1 from public.trainer_assignments ta where ta.trainer_id = auth.uid() and ta.group_id = group_memberships.group_id));
drop policy if exists assessments_trainer_read on public.assessments; create policy assessments_trainer_read on public.assessments for select to authenticated
  using (public.is_trainer() and exists (
    select 1 from public.group_memberships gm
    join public.trainer_assignments ta on ta.group_id = gm.group_id
    where gm.student_id = assessments.student_id and ta.trainer_id = auth.uid()));
drop policy if exists attendance_trainer_read on public.attendance_records; create policy attendance_trainer_read on public.attendance_records for select to authenticated
  using (public.is_trainer() and exists (
    select 1 from public.trainer_assignments ta where ta.trainer_id = auth.uid() and ta.group_id = attendance_records.group_id));

-- Guardian: linked student only
drop policy if exists guardian_links_own on public.guardian_links; create policy guardian_links_own on public.guardian_links for select to authenticated
  using (guardian_id = auth.uid());
drop policy if exists enrollments_guardian_read on public.enrollments; create policy enrollments_guardian_read on public.enrollments for select to authenticated
  using (public.is_guardian() and exists (
    select 1 from public.guardian_links gl where gl.guardian_id = auth.uid() and gl.student_id = enrollments.student_id));
drop policy if exists assessments_guardian_read on public.assessments; create policy assessments_guardian_read on public.assessments for select to authenticated
  using (public.is_guardian() and exists (
    select 1 from public.guardian_links gl where gl.guardian_id = auth.uid() and gl.student_id = assessments.student_id));

-- Supervisor: own grants + admissions (domain-wide per current schema)
drop policy if exists supervisor_grants_own on public.supervisor_grants; create policy supervisor_grants_own on public.supervisor_grants for select to authenticated
  using (supervisor_id = auth.uid());
drop policy if exists admissions_supervisor_read on public.admissions; create policy admissions_supervisor_read on public.admissions for select to authenticated
  using (public.is_supervisor());

-- Finance: student reads own; admin reads all
drop policy if exists subscriptions_student_read on public.subscriptions; create policy subscriptions_student_read on public.subscriptions for select to authenticated
  using (exists (select 1 from public.enrollments e where e.id = subscriptions.enrollment_id and e.student_id = auth.uid()));
drop policy if exists dues_student_read on public.dues; create policy dues_student_read on public.dues for select to authenticated
  using (exists (select 1 from public.subscriptions s join public.enrollments e on e.id=s.enrollment_id where s.id = dues.subscription_id and e.student_id = auth.uid()));
drop policy if exists payments_student_read on public.payments; create policy payments_student_read on public.payments for select to authenticated
  using (exists (select 1 from public.dues d join public.subscriptions s on s.id=d.subscription_id join public.enrollments e on e.id=s.enrollment_id where d.id=payments.due_id and e.student_id=auth.uid()));
drop policy if exists financial_holds_student_read on public.financial_holds; create policy financial_holds_student_read on public.financial_holds for select to authenticated
  using (exists (select 1 from public.enrollments e where e.id = financial_holds.enrollment_id and e.student_id = auth.uid()));

-- Admin reads all finance/academic/admissions
drop policy if exists admin_all_enrollments on public.enrollments; create policy admin_all_enrollments on public.enrollments for select to authenticated using (public.is_admin());
drop policy if exists admin_all_assessments on public.assessments; create policy admin_all_assessments on public.assessments for select to authenticated using (public.is_admin());
drop policy if exists admin_all_attendance on public.attendance_records; create policy admin_all_attendance on public.attendance_records for select to authenticated using (public.is_admin());
drop policy if exists admin_all_groups on public.groups; create policy admin_all_groups on public.groups for select to authenticated using (public.is_admin());
drop policy if exists admin_all_memberships on public.group_memberships; create policy admin_all_memberships on public.group_memberships for select to authenticated using (public.is_admin());
drop policy if exists admin_all_subscriptions on public.subscriptions; create policy admin_all_subscriptions on public.subscriptions for select to authenticated using (public.is_admin());
drop policy if exists admin_all_dues on public.dues; create policy admin_all_dues on public.dues for select to authenticated using (public.is_admin());
drop policy if exists admin_all_payments on public.payments; create policy admin_all_payments on public.payments for select to authenticated using (public.is_admin());
drop policy if exists admin_all_holds on public.financial_holds; create policy admin_all_holds on public.financial_holds for select to authenticated using (public.is_admin());
drop policy if exists admin_all_admissions on public.admissions; create policy admin_all_admissions on public.admissions for select to authenticated using (public.is_admin());
drop policy if exists admin_all_trainer_apps on public.trainer_applications; create policy admin_all_trainer_apps on public.trainer_applications for select to authenticated using (public.is_admin());
drop policy if exists admin_all_waitlist on public.waitlist_requests; create policy admin_all_waitlist on public.waitlist_requests for select to authenticated using (public.is_admin());
drop policy if exists admin_all_notifications on public.notifications; create policy admin_all_notifications on public.notifications for select to authenticated using (public.is_admin());
drop policy if exists admin_all_outbox on public.notification_outbox; create policy admin_all_outbox on public.notification_outbox for select to authenticated using (public.is_admin());
drop policy if exists admin_all_audit on public.audit_events; create policy admin_all_audit on public.audit_events for select to authenticated using (public.is_admin());
drop policy if exists admin_all_grants on public.supervisor_grants; create policy admin_all_grants on public.supervisor_grants for select to authenticated using (public.is_admin());
drop policy if exists admin_all_assignments on public.trainer_assignments; create policy admin_all_assignments on public.trainer_assignments for select to authenticated using (public.is_admin());
drop policy if exists admin_all_guardian_links on public.guardian_links; create policy admin_all_guardian_links on public.guardian_links for select to authenticated using (public.is_admin());
drop policy if exists admin_all_lessons on public.lessons; create policy admin_all_lessons on public.lessons for select to authenticated using (public.is_admin());
drop policy if exists admin_all_courses on public.courses; create policy admin_all_courses on public.courses for select to authenticated using (public.is_admin());
drop policy if exists admin_all_programs on public.programs; create policy admin_all_programs on public.programs for select to authenticated using (public.is_admin());

-- Notifications: own read
drop policy if exists notifications_own_read on public.notifications; create policy notifications_own_read on public.notifications for select to authenticated
  using (recipient_id = auth.uid());

-- Trainer reads own assignments
drop policy if exists trainer_assignments_own on public.trainer_assignments; create policy trainer_assignments_own on public.trainer_assignments for select to authenticated
  using (trainer_id = auth.uid());

-- Lessons: members of the group or admin or trainer assigned
drop policy if exists lessons_member_read on public.lessons; create policy lessons_member_read on public.lessons for select to authenticated
  using (public.is_admin() or public.is_trainer() or exists (
    select 1 from public.group_memberships gm where gm.group_id = lessons.group_id and gm.student_id = auth.uid()));

-- Trainer applications: own + admin
drop policy if exists trainer_apps_own on public.trainer_applications; create policy trainer_apps_own on public.trainer_applications for select to authenticated
  using (exists (select 1 from public.admissions a where a.id = trainer_applications.admission_id and a.applicant_user_id = auth.uid()) or public.is_admin());

-- Admissions: own (student) + admin + supervisor (already)
drop policy if exists admissions_own on public.admissions; create policy admissions_own on public.admissions for select to authenticated
  using (applicant_user_id = auth.uid() or public.is_admin() or public.is_supervisor());

-- Waitlist: own + admin
drop policy if exists waitlist_own on public.waitlist_requests; create policy waitlist_own on public.waitlist_requests for select to authenticated
  using (exists (select 1 from public.enrollments e where e.id = waitlist_requests.enrollment_id and e.student_id = auth.uid()) or public.is_admin());

-- student_blocks: admin only
drop policy if exists student_blocks_admin on public.student_blocks; create policy student_blocks_admin on public.student_blocks for select to authenticated
  using (public.is_admin());
