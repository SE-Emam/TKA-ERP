\set ON_ERROR_STOP on

do $$
declare
  table_count integer;
  unsecured_count integer;
  policy_count integer;
begin
  select count(*) into table_count
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p');
  if table_count <> 30 then
    raise exception 'expected 30 public tables, found %', table_count;
  end if;

  select count(*) into unsecured_count
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind in ('r', 'p')
    and (not c.relrowsecurity or not c.relforcerowsecurity);
  if unsecured_count <> 0 then
    raise exception '% public tables are missing ENABLE/FORCE RLS', unsecured_count;
  end if;

  select count(*) into policy_count from pg_policies where schemaname = 'public';
  if policy_count < 84 then
    raise exception 'expected at least 84 RLS policies, found %', policy_count;
  end if;

  if has_table_privilege('anon', 'public.payments', 'INSERT')
     or has_table_privilege('authenticated', 'public.payments', 'INSERT') then
    raise exception 'anon or authenticated unexpectedly has payment INSERT';
  end if;

  -- Certificate lookup gate: closed to every client role, with no policy.
  if has_table_privilege('anon', 'public.certificate_lookup_config', 'SELECT')
     or has_table_privilege('authenticated', 'public.certificate_lookup_config', 'SELECT')
     or has_table_privilege('anon', 'public.certificate_lookup_config', 'UPDATE') then
    raise exception 'certificate lookup gate exposed to a client role';
  end if;

  if exists (
    select 1 from pg_policies
     where schemaname = 'public' and tablename = 'certificate_lookup_config'
  ) then
    raise exception 'certificate lookup gate has an RLS policy; it must stay closed';
  end if;

  if has_table_privilege('anon', 'public.attendance_records', 'INSERT')
     or has_table_privilege('authenticated', 'public.attendance_records', 'INSERT') then
    raise exception 'anon or authenticated unexpectedly has attendance INSERT';
  end if;

  if has_function_privilege('anon', 'private.reject_immutable_row_change()', 'EXECUTE')
     or has_function_privilege('authenticated', 'private.reject_immutable_row_change()', 'EXECUTE') then
    raise exception 'trigger function EXECUTE leaked to a client role';
  end if;
end;
$$;

create table public.default_privilege_probe (id integer primary key);
create sequence public.default_privilege_sequence_probe;
create function public.default_privilege_function_probe() returns integer
language sql immutable as 'select 1';
do $$
begin
  if has_table_privilege('anon', 'public.default_privilege_probe', 'SELECT')
     or has_table_privilege('authenticated', 'public.default_privilege_probe', 'SELECT')
     or has_table_privilege('service_role', 'public.default_privilege_probe', 'SELECT') then
    raise exception 'future table inherited a client/service grant';
  end if;
  if has_sequence_privilege('anon', 'public.default_privilege_sequence_probe', 'USAGE')
     or has_sequence_privilege('authenticated', 'public.default_privilege_sequence_probe', 'USAGE')
     or has_sequence_privilege('service_role', 'public.default_privilege_sequence_probe', 'USAGE') then
    raise exception 'future sequence inherited a client/service grant';
  end if;
  if has_function_privilege('anon', 'public.default_privilege_function_probe()', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.default_privilege_function_probe()', 'EXECUTE')
     or has_function_privilege('service_role', 'public.default_privilege_function_probe()', 'EXECUTE') then
    raise exception 'future function inherited a client/service grant';
  end if;
end;
$$;
drop table public.default_privilege_probe;
drop sequence public.default_privilege_sequence_probe;
drop function public.default_privilege_function_probe();

-- Synthetic fixtures for valid cross-table relationships.
insert into auth.users (id) values
  ('00000000-0000-0000-0000-000000000001'), -- student A
  ('00000000-0000-0000-0000-000000000002'), -- student B
  ('00000000-0000-0000-0000-000000000003'), -- trainer A
  ('00000000-0000-0000-0000-000000000004'), -- trainer B
  ('00000000-0000-0000-0000-000000000005'); -- synthetic admin/actor

insert into public.programs (id, slug, title, published) values
  ('10000000-0000-0000-0000-000000000001', 'synthetic-program', 'Synthetic Program', false);

insert into public.courses (id, program_id, slug, title, mode, published) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'course-a', 'Course A', 'approval_required', false),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'course-b', 'Course B', 'free', false);

insert into public.enrollments (id, student_id, course_id, status) values
  ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'active'),
  ('30000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', 'active');

insert into public.groups (id, course_id, code, level_name, planned_lessons, lesson_minutes, created_by) values
  ('40000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'SYN-A', 'A1', 8, 60, '00000000-0000-0000-0000-000000000005'),
  ('40000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', 'SYN-B', 'B1', 8, 60, '00000000-0000-0000-0000-000000000005');

insert into public.trainer_assignments (id, group_id, trainer_id, subject, assigned_by) values
  ('50000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'Synthetic subject A', '00000000-0000-0000-0000-000000000005'),
  ('50000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000004', 'Synthetic subject B', '00000000-0000-0000-0000-000000000005');

insert into public.group_memberships (id, group_id, enrollment_id, course_id, student_id, assigned_by) values
  ('60000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000005'),
  ('60000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000005');

update public.group_memberships
set started_at = now() - interval '1 day', ended_at = now()
where id = '60000000-0000-0000-0000-000000000002';

insert into public.lessons (id, group_id, trainer_assignment_id, status) values
  ('70000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', 'ended'),
  ('70000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-000000000002', 'ended');

insert into public.attendance_records (id, lesson_id, group_id, membership_id, student_id, status, submitted_by) values
  ('80000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'present', '00000000-0000-0000-0000-000000000003');

insert into public.assessments (id, enrollment_id, trainer_id, student_id, course_id, group_id, membership_id, trainer_assignment_id, score, is_final, components_version) values
  ('90000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', 80, true, 'synthetic-v1');

insert into public.subscriptions (id, enrollment_id, amount_minor, currency, period, starts_on, created_by) values
  ('a0000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 10000, 'EGP', 'monthly', date '2026-01-01', '00000000-0000-0000-0000-000000000005');
insert into public.dues (id, subscription_id, due_on, amount_minor, currency, created_by) values
  ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', date '2026-01-15', 10000, 'EGP', '00000000-0000-0000-0000-000000000005'),
  ('b0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', date '2026-02-15', 10000, 'EGP', '00000000-0000-0000-0000-000000000005');
insert into public.payments (id, due_id, amount_minor, currency, method, paid_at, collected_by, idempotency_key) values
  ('c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 10000, 'EGP', 'instapay', now(), '00000000-0000-0000-0000-000000000005', 'synthetic-payment-1');

-- Negative relationship and finance cases must fail at the database boundary.
do $$
begin
  begin
    insert into public.group_memberships (id, group_id, enrollment_id, course_id, student_id, assigned_by)
    values ('60000000-0000-0000-0000-000000000011', '40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000005');
    raise exception 'expected cross-course membership rejection';
  exception when foreign_key_violation then null;
  end;

  begin
    insert into public.lessons (id, group_id, trainer_assignment_id, status)
    values ('70000000-0000-0000-0000-000000000011', '40000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000002', 'scheduled');
    raise exception 'expected lesson/assignment group mismatch rejection';
  exception when foreign_key_violation then null;
  end;

  begin
    insert into public.attendance_records (id, lesson_id, group_id, membership_id, student_id, status, submitted_by)
    values ('80000000-0000-0000-0000-000000000011', '70000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'absent', '00000000-0000-0000-0000-000000000003');
    raise exception 'expected attendance foreign-student rejection';
  exception when foreign_key_violation then null;
  end;

  begin
    insert into public.assessments (id, enrollment_id, trainer_id, student_id, course_id, group_id, membership_id, trainer_assignment_id, score, components_version)
    values ('90000000-0000-0000-0000-000000000011', '30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000002', 70, 'synthetic-v1');
    raise exception 'expected assessment trainer/group mismatch rejection';
  exception when foreign_key_violation then null;
  end;

  begin
    insert into public.dues (id, subscription_id, due_on, amount_minor, currency, created_by)
    values ('b0000000-0000-0000-0000-000000000011', 'a0000000-0000-0000-0000-000000000001', date '2026-03-15', 9000, 'EGP', '00000000-0000-0000-0000-000000000005');
    raise exception 'expected subscription/due amount mismatch rejection';
  exception when foreign_key_violation then null;
  end;

  begin
    insert into public.payments (id, due_id, amount_minor, currency, method, paid_at, collected_by, idempotency_key)
    values ('c0000000-0000-0000-0000-000000000011', 'b0000000-0000-0000-0000-000000000002', 9000, 'EGP', 'instapay', now(), '00000000-0000-0000-0000-000000000005', 'synthetic-payment-bad-amount');
    raise exception 'expected due/payment amount mismatch rejection';
  exception when foreign_key_violation then null;
  end;

  begin
    insert into public.payments (id, due_id, amount_minor, currency, method, paid_at, collected_by, idempotency_key)
    values ('c0000000-0000-0000-0000-000000000012', 'b0000000-0000-0000-0000-000000000002', 10000, 'SAR', 'instapay', now(), '00000000-0000-0000-0000-000000000005', 'synthetic-payment-bad-currency');
    raise exception 'expected due/payment currency mismatch rejection';
  exception when foreign_key_violation then null;
  end;

  begin
    insert into public.subscriptions (id, enrollment_id, amount_minor, currency, period, starts_on, created_by)
    values ('a0000000-0000-0000-0000-000000000011', '30000000-0000-0000-0000-000000000001', 10000, 'USD', 'monthly', date '2026-01-01', '00000000-0000-0000-0000-000000000005');
    raise exception 'expected unsupported currency rejection';
  exception when check_violation then null;
  end;

  begin
    insert into public.certificates (id, student_id, enrollment_id, qualifying_assessment_id, course_id, qualifying_assessment_score, qualifying_assessment_is_final, idempotency_key, issued_by)
    values ('d0000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 80, true, 'synthetic-cert-unapproved', '00000000-0000-0000-0000-000000000005');
    raise exception 'expected unapproved assessment certificate rejection';
  exception when check_violation then null;
  end;

  begin
    insert into public.assessment_letters (id, assessment_id, student_id, channel, sent_by)
    values ('f0000000-0000-0000-0000-000000000011', '90000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'email', '00000000-0000-0000-0000-000000000005');
    raise exception 'expected assessment-letter foreign-student rejection';
  exception when foreign_key_violation then null;
  end;
end;
$$;

-- Append-only enforcement is tested against the real trigger implementation.
do $$
begin
  begin
    update public.payments set amount_minor = 1 where id = 'c0000000-0000-0000-0000-000000000001';
    raise exception 'expected payment immutability rejection';
  exception when sqlstate '55000' then null;
  end;
  begin
    delete from public.audit_events where id = 'e0000000-0000-0000-0000-000000000001';
    -- No row is present; exercise the trigger with a synthetic event first.
    insert into public.audit_events (id, action_key, subject_type)
    values ('e0000000-0000-0000-0000-000000000001', 'synthetic.test', 'synthetic');
    delete from public.audit_events where id = 'e0000000-0000-0000-0000-000000000001';
    raise exception 'expected audit immutability rejection';
  exception when sqlstate '55000' then null;
  end;
end;
$$;

-- DB-02: object-scoped grants must name an existing target; global scopes must not.
do $$
declare
  grant_id uuid;
begin
  begin
    insert into public.supervisor_grants (supervisor_id, permission_key, scope_type, scope_id, granted_by)
    values ('00000000-0000-0000-0000-000000000004', 'synthetic.review', 'course', null, '00000000-0000-0000-0000-000000000005');
    raise exception 'expected course grant with NULL scope_id rejection';
  exception when check_violation then null;
  end;

  begin
    insert into public.supervisor_grants (supervisor_id, permission_key, scope_type, scope_id, granted_by)
    values ('00000000-0000-0000-0000-000000000004', 'synthetic.review', 'group', '40000000-0000-0000-0000-0000000000ff', '00000000-0000-0000-0000-000000000005');
    raise exception 'expected group grant with unknown scope_id rejection';
  exception when foreign_key_violation then null;
  end;

  begin
    insert into public.supervisor_grants (supervisor_id, permission_key, scope_type, scope_id, granted_by)
    values ('00000000-0000-0000-0000-000000000004', 'synthetic.review', 'all', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000005');
    raise exception 'expected global grant with scope_id rejection';
  exception when check_violation then null;
  end;

  insert into public.supervisor_grants (supervisor_id, permission_key, scope_type, scope_id, granted_by)
  values ('00000000-0000-0000-0000-000000000004', 'synthetic.review', 'group', '40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000005')
  returning id into grant_id;

  insert into public.supervisor_grants (supervisor_id, permission_key, scope_type, scope_id, granted_by)
  values ('00000000-0000-0000-0000-000000000004', 'synthetic.admissions_review', 'admissions', null, '00000000-0000-0000-0000-000000000005')
  returning id into grant_id;

  begin
    update public.supervisor_grants set scope_type = 'course' where id = grant_id;
    raise exception 'expected admissions grant retargeted to course without scope_id rejection';
  exception when check_violation then null;
  end;
end;
$$;

-- DB-05: locale is provisional; no implicit default is written for new profiles.
do $$
declare
  locale_default text;
  locale_nullable text;
  locale_value text := 'unexpected';
begin
  select column_default, is_nullable into locale_default, locale_nullable
  from information_schema.columns
  where table_schema = 'public' and table_name = 'profiles' and column_name = 'preferred_locale';

  if locale_default is not null or locale_nullable <> 'YES' then
    raise exception 'preferred_locale must have no default and allow NULL (default=%, nullable=%)',
      locale_default, locale_nullable;
  end if;

  insert into public.profiles (id, display_name)
  values ('00000000-0000-0000-0000-000000000001', 'Synthetic Student A');

  select preferred_locale into locale_value
  from public.profiles where id = '00000000-0000-0000-0000-000000000001';

  if locale_value is not null then
    raise exception 'profile preferred_locale unexpectedly defaulted to %', locale_value;
  end if;
end;
$$;

-- DB-03: attendance is editable while unapproved, then frozen; identity is fixed.
do $$
begin
  begin
    insert into public.attendance_records (id, lesson_id, group_id, membership_id, student_id, status, submitted_by, approved_at)
    values ('80000000-0000-0000-0000-000000000021', '70000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000002', '60000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002', 'present', '00000000-0000-0000-0000-000000000004', now());
    raise exception 'expected attendance approval without actor rejection';
  exception when check_violation then null;
  end;

  begin
    update public.attendance_records set membership_id = '60000000-0000-0000-0000-000000000002'
    where id = '80000000-0000-0000-0000-000000000001';
    raise exception 'expected attendance identity rewrite rejection';
  exception when sqlstate '55000' then null;
  end;

  update public.attendance_records
  set status = 'excused', excused_before_lesson = true
  where id = '80000000-0000-0000-0000-000000000001';

  begin
    update public.attendance_records set approved_at = now()
    where id = '80000000-0000-0000-0000-000000000001';
    raise exception 'expected partial attendance approval rejection';
  exception when check_violation then null;
  end;

  update public.attendance_records
  set approved_by = '00000000-0000-0000-0000-000000000003', approved_at = now()
  where id = '80000000-0000-0000-0000-000000000001';

  begin
    update public.attendance_records set status = 'present'
    where id = '80000000-0000-0000-0000-000000000001';
    raise exception 'expected approved attendance edit rejection';
  exception when sqlstate '55000' then null;
  end;

  begin
    delete from public.attendance_records where id = '80000000-0000-0000-0000-000000000001';
    raise exception 'expected attendance delete rejection';
  exception when sqlstate '55000' then null;
  end;
end;
$$;

-- DB-06: assessments start unapproved; approval is the only allowed transition.
do $$
begin
  if exists (
    select 1 from public.assessments
    where id = '90000000-0000-0000-0000-000000000001' and approved_at is not null
  ) then
    raise exception 'assessment was approved implicitly at insert';
  end if;

  begin
    update public.assessments set score = 85
    where id = '90000000-0000-0000-0000-000000000001';
    raise exception 'expected pre-approval assessment edit rejection';
  exception when sqlstate '55000' then null;
  end;

  update public.assessments
  set approved_by = '00000000-0000-0000-0000-000000000003', approved_at = now()
  where id = '90000000-0000-0000-0000-000000000001';

  begin
    update public.assessments set notes_private = 'synthetic note'
    where id = '90000000-0000-0000-0000-000000000001';
    raise exception 'expected approved assessment edit rejection';
  exception when sqlstate '55000' then null;
  end;

  begin
    delete from public.assessments where id = '90000000-0000-0000-0000-000000000001';
    raise exception 'expected assessment delete rejection';
  exception when sqlstate '55000' then null;
  end;

  begin
    insert into public.assessments (id, enrollment_id, trainer_id, student_id, course_id, group_id, membership_id, trainer_assignment_id, score, components_version, approved_at)
    values ('90000000-0000-0000-0000-000000000021', '30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', 70, 'synthetic-v1', now());
    raise exception 'expected assessment approval without actor rejection';
  exception when check_violation then null;
  end;
end;
$$;

-- Certificates can now be issued for the approved assessment.
insert into public.certificates (id, student_id, enrollment_id, qualifying_assessment_id, course_id, qualifying_assessment_score, qualifying_assessment_is_final, certificate_number, idempotency_key, issued_by) values
  ('d0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 80, true, 'SYNTHETIC-CERT-001', 'synthetic-certificate-1', '00000000-0000-0000-0000-000000000005');

do $$
begin
  begin
    insert into public.certificates (id, student_id, enrollment_id, qualifying_assessment_id, course_id, qualifying_assessment_score, qualifying_assessment_is_final, idempotency_key, issued_by)
    values ('d0000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 70, true, 'synthetic-certificate-fail', '00000000-0000-0000-0000-000000000005');
    raise exception 'expected certificate pass-mark rejection';
  exception when check_violation then null;
  end;

  begin
    insert into public.certificates (id, student_id, enrollment_id, qualifying_assessment_id, course_id, qualifying_assessment_score, qualifying_assessment_is_final, idempotency_key, issued_by)
    values ('d0000000-0000-0000-0000-000000000012', '00000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 80, true, 'synthetic-certificate-foreign-owner', '00000000-0000-0000-0000-000000000005');
    raise exception 'expected certificate foreign-owner rejection';
  exception when foreign_key_violation then null;
  end;
end;
$$;

-- Hardening triggers are internal: no client role may execute them directly.
do $$
declare
  signature text;
begin
  foreach signature in array array[
    'private.validate_supervisor_grant_scope()',
    'private.enforce_attendance_lifecycle()',
    'private.enforce_assessment_lifecycle()'
  ] loop
    if has_function_privilege('anon', signature, 'EXECUTE')
       or has_function_privilege('authenticated', signature, 'EXECUTE')
       or has_function_privilege('service_role', signature, 'EXECUTE') then
      raise exception 'trigger function % EXECUTE leaked to a client role', signature;
    end if;
  end loop;
end;
$$;

select 'database verification passed' as result;
