-- ===========================================================================
-- HARD GUARD: this file is NOT a migration any more.
-- ===========================================================================
-- It lives outside supabase/migrations on purpose: `supabase db push`,
-- `supabase migration up` and any other tool that walks the migrations
-- directory used to apply it, which on a hosted project would create the five
-- synthetic logins. Local dev and the database harness opt in explicitly:
--   PGOPTIONS='-c tka.allow_synthetic_seed=on' psql -f <this file>
-- Anything else refuses.
-- ===========================================================================
do $$
begin
  if current_setting('tka.allow_synthetic_seed', true) is distinct from 'on' then
    raise exception 'refusing to run the synthetic seed: set tka.allow_synthetic_seed=on (local dev and the database harness only)';
  end if;
end;
$$;

-- ===========================================================================
-- SYNTHETIC SEED DATA (TESTING ONLY)
-- ===========================================================================
-- This migration inserts clearly synthetic, fake data for local/dev testing.
-- It is NOT production data: all names, emails, and identifiers are obviously
-- fake (Demo ... 001, *.example.test). No real PII. Do not use in production.
--
-- Skipped tables (intentional):
--   * auth.users: only minimal id rows are inserted (no credentials/PII).
--   * student_private_data: sensitive; intentionally left empty.
--   * certificates: deferred per owner decision OWNER-2026-11-01-04.
--   * assessment_letters: not required by seed scope.
--   * audit_events / audit_archive / lessons? lessons inserted only to support attendance.
--   * lessons: inserted (3) to support attendance_records.
--
-- Wrapped in a single transaction.
-- ===========================================================================

begin;

-- Local Auth integration fixtures need real, sign-in-capable identities rather
-- than bare auth.users placeholders. This synthetic instance is local-only;
-- public user/profile/role data is still seeded below with the same fixed IDs.
do $$ begin
  if to_regclass('auth.instances') is not null then
    insert into auth.instances (id, uuid, raw_base_config, created_at, updated_at)
    values (
      '00000000-0000-0000-0000-000000000000',
      '00000000-0000-0000-0000-000000000000',
      '{"site_url":"http://127.0.0.1:3000","uri_allow_list":"","disable_signup":true}',
      now(), now()
    ) on conflict (id) do nothing;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- auth.users (synthetic local sign-in identities for the Auth/RLS matrix)
-- ---------------------------------------------------------------------------
insert into auth.users (id) values
  ('aaaaaaaa-0000-0000-0000-000000000001'), -- Demo Admin
  ('aaaaaaaa-0000-0000-0000-000000000002'), -- Demo Supervisor
  ('aaaaaaaa-0000-0000-0000-000000000003'), -- Demo Trainer
  ('aaaaaaaa-0000-0000-0000-000000000004'), -- Demo Student
  ('aaaaaaaa-0000-0000-0000-000000000005'); -- Demo Guardian

do $$ begin
if to_regclass('auth.identities') is not null then
update auth.users
   set email = case id
     when 'aaaaaaaa-0000-0000-0000-000000000001'::uuid then 'admin@tka.test'
     when 'aaaaaaaa-0000-0000-0000-000000000002'::uuid then 'supervisor@tka.test'
     when 'aaaaaaaa-0000-0000-0000-000000000003'::uuid then 'trainer@tka.test'
     when 'aaaaaaaa-0000-0000-0000-000000000004'::uuid then 'student@tka.test'
     else 'guardian@tka.test' end,
       created_at = coalesce(created_at, now())
 where id in (
   'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000002',
   'aaaaaaaa-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000004',
   'aaaaaaaa-0000-0000-0000-000000000005'
 );

-- The app integration suite uses these fixed synthetic accounts locally. They
-- are created with a password nobody holds: the hash below belongs to a random
-- value that was generated once and thrown away, so no password is recorded in
-- this repository. Create a real local login with scripts/create-test-accounts.mjs,
-- which reads TKA_TEST_PASSWORD, and never run this seed against a hosted project.
update auth.users
   set instance_id = '00000000-0000-0000-0000-000000000000',
       aud = 'authenticated',
       role = 'authenticated',
       encrypted_password = '$2b$12$mcdf8e07gTF8TKL21X/qSe/k7Q0lyML1.Lgzpdun3VpcJ8JxhMq4e',
       confirmation_token = '', recovery_token = '', email_change_token_new = '',
       email_change = '', phone_change = '', phone_change_token = '',
       email_confirmed_at = coalesce(email_confirmed_at, now()),
       raw_app_meta_data = '{"provider":"email","providers":["email"]}'::jsonb,
       raw_user_meta_data = jsonb_build_object('display_name', case id
         when 'aaaaaaaa-0000-0000-0000-000000000001'::uuid then 'Demo Admin 001'
         when 'aaaaaaaa-0000-0000-0000-000000000002'::uuid then 'Demo Supervisor 001'
         when 'aaaaaaaa-0000-0000-0000-000000000003'::uuid then 'Demo Trainer 001'
         when 'aaaaaaaa-0000-0000-0000-000000000004'::uuid then 'Demo Student 001'
         else 'Demo Guardian 001' end),
       updated_at = now()
 where id in (
   'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000002',
   'aaaaaaaa-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000004',
   'aaaaaaaa-0000-0000-0000-000000000005'
 );

insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.email, u.id, jsonb_build_object('sub', u.id::text, 'email', u.email), 'email', null, now(), now()
  from auth.users u
 where u.id in (
   'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000002',
   'aaaaaaaa-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000004',
   'aaaaaaaa-0000-0000-0000-000000000005'
 )
on conflict (provider_id, provider) do nothing;
end if;
end $$;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
insert into public.profiles (id, display_name, preferred_locale) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Demo Admin 001', null),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'Demo Supervisor 001', null),
  ('aaaaaaaa-0000-0000-0000-000000000003', 'Demo Trainer 001', null),
  ('aaaaaaaa-0000-0000-0000-000000000004', 'Demo Student 001', null),
  ('aaaaaaaa-0000-0000-0000-000000000005', 'Demo Guardian 001', null);

-- ---------------------------------------------------------------------------
-- user_roles
-- ---------------------------------------------------------------------------
insert into public.user_roles (user_id, role, granted_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'admin', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'supervisor', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('aaaaaaaa-0000-0000-0000-000000000003', 'trainer', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('aaaaaaaa-0000-0000-0000-000000000004', 'student', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('aaaaaaaa-0000-0000-0000-000000000005', 'guardian', 'aaaaaaaa-0000-0000-0000-000000000001');

-- ---------------------------------------------------------------------------
-- account_states (all active)
-- ---------------------------------------------------------------------------
insert into public.account_states (user_id, status, changed_by, reason_code) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'active', 'aaaaaaaa-0000-0000-0000-000000000001', 'seed'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'active', 'aaaaaaaa-0000-0000-0000-000000000001', 'seed'),
  ('aaaaaaaa-0000-0000-0000-000000000003', 'active', 'aaaaaaaa-0000-0000-0000-000000000001', 'seed'),
  ('aaaaaaaa-0000-0000-0000-000000000004', 'active', 'aaaaaaaa-0000-0000-0000-000000000001', 'seed'),
  ('aaaaaaaa-0000-0000-0000-000000000005', 'active', 'aaaaaaaa-0000-0000-0000-000000000001', 'seed');

-- ---------------------------------------------------------------------------
-- programs
-- ---------------------------------------------------------------------------
insert into public.programs (id, slug, title, published) values
  ('bbbbbbbb-0000-0000-0000-000000000001', 'demo-program-1', 'Demo Program 001', true),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'demo-program-2', 'Demo Program 002', true),
  ('bbbbbbbb-0000-0000-0000-000000000003', 'demo-program-3', 'Demo Program 003', false);

-- ---------------------------------------------------------------------------
-- courses
-- ---------------------------------------------------------------------------
insert into public.courses (id, program_id, slug, title, mode, published, min_age, max_age) values
  ('cccccccc-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', 'demo-course-1', 'Demo Course 001', 'approval_required', true, 8, 18),
  ('cccccccc-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000001', 'demo-course-2', 'Demo Course 002', 'free', true, 8, 18),
  ('cccccccc-0000-0000-0000-000000000003', 'bbbbbbbb-0000-0000-0000-000000000002', 'demo-course-3', 'Demo Course 003', 'approval_required', false, 10, 20),
  ('cccccccc-0000-0000-0000-000000000004', 'bbbbbbbb-0000-0000-0000-000000000002', 'demo-course-4', 'Demo Course 004', 'free', true, 6, 16),
  ('cccccccc-0000-0000-0000-000000000005', 'bbbbbbbb-0000-0000-0000-000000000003', 'demo-course-5', 'Demo Course 005', 'approval_required', false, 12, 25);

-- ---------------------------------------------------------------------------
-- admissions
-- ---------------------------------------------------------------------------
insert into public.admissions (id, applicant_user_id, kind, course_id, status, submitted_by, reviewed_by, reviewed_at) values
  ('adadadad-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000004', 'student_course', 'cccccccc-0000-0000-0000-000000000001', 'approved', 'aaaaaaaa-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', now()),
  ('adadadad-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000003', 'trainer_application', null, 'pending', 'aaaaaaaa-0000-0000-0000-000000000003', null, null);

-- ---------------------------------------------------------------------------
-- enrollments (3 for the demo student across 3 courses)
-- ---------------------------------------------------------------------------
insert into public.enrollments (id, student_id, course_id, admission_id, status, started_at) values
  ('eeeeeeee-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000004', 'cccccccc-0000-0000-0000-000000000001', 'adadadad-0000-0000-0000-000000000001', 'active', now()),
  ('eeeeeeee-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000004', 'cccccccc-0000-0000-0000-000000000002', null, 'active', now()),
  ('eeeeeeee-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000004', 'cccccccc-0000-0000-0000-000000000003', null, 'pending', null);

-- ---------------------------------------------------------------------------
-- groups
-- ---------------------------------------------------------------------------
insert into public.groups (id, course_id, code, level_name, planned_lessons, lesson_minutes, status, created_by) values
  ('dddddddd-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001', 'DEMO-G1', 'A1', 8, 60, 'open', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('dddddddd-0000-0000-0000-000000000002', 'cccccccc-0000-0000-0000-000000000002', 'DEMO-G2', 'B1', 10, 45, 'in_progress', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('dddddddd-0000-0000-0000-000000000003', 'cccccccc-0000-0000-0000-000000000003', 'DEMO-G3', 'C1', 12, 90, 'open', 'aaaaaaaa-0000-0000-0000-000000000001');

-- ---------------------------------------------------------------------------
-- trainer_assignments (1 trainer -> 2 groups)
-- ---------------------------------------------------------------------------
insert into public.trainer_assignments (id, group_id, trainer_id, subject, assigned_by) values
  ('55555555-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000003', 'Demo Subject 001', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('55555555-0000-0000-0000-000000000002', 'dddddddd-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000003', 'Demo Subject 002', 'aaaaaaaa-0000-0000-0000-000000000001');

-- ---------------------------------------------------------------------------
-- group_memberships (student in 2 groups)
-- ---------------------------------------------------------------------------
insert into public.group_memberships (id, group_id, enrollment_id, course_id, student_id, assigned_by) values
  ('66666666-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('66666666-0000-0000-0000-000000000002', 'dddddddd-0000-0000-0000-000000000002', 'eeeeeeee-0000-0000-0000-000000000002', 'cccccccc-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001');

-- ---------------------------------------------------------------------------
-- lessons (to support attendance)
-- ---------------------------------------------------------------------------
insert into public.lessons (id, group_id, trainer_assignment_id, status) values
  ('77777777-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000001', '55555555-0000-0000-0000-000000000001', 'ended'),
  ('77777777-0000-0000-0000-000000000002', 'dddddddd-0000-0000-0000-000000000002', '55555555-0000-0000-0000-000000000002', 'ended'),
  ('77777777-0000-0000-0000-000000000003', 'dddddddd-0000-0000-0000-000000000001', '55555555-0000-0000-0000-000000000001', 'ended');

-- ---------------------------------------------------------------------------
-- attendance_records (3)
-- ---------------------------------------------------------------------------
insert into public.attendance_records (id, lesson_id, group_id, membership_id, student_id, status, submitted_by) values
  ('88888888-0000-0000-0000-000000000001', '77777777-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000001', '66666666-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000004', 'present', 'aaaaaaaa-0000-0000-0000-000000000003'),
  ('88888888-0000-0000-0000-000000000002', '77777777-0000-0000-0000-000000000002', 'dddddddd-0000-0000-0000-000000000002', '66666666-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000004', 'absent', 'aaaaaaaa-0000-0000-0000-000000000003'),
  ('88888888-0000-0000-0000-000000000003', '77777777-0000-0000-0000-000000000003', 'dddddddd-0000-0000-0000-000000000001', '66666666-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000004', 'excused', 'aaaaaaaa-0000-0000-0000-000000000003');

-- approve the first attendance record
update public.attendance_records
set approved_by = 'aaaaaaaa-0000-0000-0000-000000000003', approved_at = now()
where id = '88888888-0000-0000-0000-000000000001';

-- ---------------------------------------------------------------------------
-- assessments (2: one pending, one approved)
-- ---------------------------------------------------------------------------
insert into public.assessments (id, enrollment_id, trainer_id, student_id, course_id, group_id, membership_id, trainer_assignment_id, score, component_scores, is_final, components_version, approved_at, approved_by) values
  ('99999999-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000004', 'cccccccc-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000001', '66666666-0000-0000-0000-000000000001', '55555555-0000-0000-0000-000000000001', 70.00, '{}'::jsonb, false, 'demo-v1', null, null);

insert into public.assessments (id, enrollment_id, trainer_id, student_id, course_id, group_id, membership_id, trainer_assignment_id, score, component_scores, is_final, components_version, approved_at, approved_by) values
  ('99999999-0000-0000-0000-000000000002', 'eeeeeeee-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000004', 'cccccccc-0000-0000-0000-000000000002', 'dddddddd-0000-0000-0000-000000000002', '66666666-0000-0000-0000-000000000002', '55555555-0000-0000-0000-000000000002', 85.00, '{}'::jsonb, true, 'demo-v1', null, null);

-- approve the second assessment via the allowed transition
update public.assessments
set approved_by = 'aaaaaaaa-0000-0000-0000-000000000003', approved_at = now()
where id = '99999999-0000-0000-0000-000000000002';

-- ---------------------------------------------------------------------------
-- subscriptions + dues + payments
-- ---------------------------------------------------------------------------
insert into public.subscriptions (id, enrollment_id, amount_minor, currency, period, starts_on, created_by) values
  ('abababab-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000001', 10000, 'EGP', 'monthly', date '2026-01-01', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('abababab-0000-0000-0000-000000000002', 'eeeeeeee-0000-0000-0000-000000000002', 15000, 'EGP', 'monthly', date '2026-01-01', 'aaaaaaaa-0000-0000-0000-000000000001');

insert into public.dues (id, subscription_id, due_on, amount_minor, currency, created_by) values
  ('acacacac-0000-0000-0000-000000000001', 'abababab-0000-0000-0000-000000000001', date '2026-01-15', 10000, 'EGP', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('acacacac-0000-0000-0000-000000000002', 'abababab-0000-0000-0000-000000000002', date '2026-01-15', 15000, 'EGP', 'aaaaaaaa-0000-0000-0000-000000000001');

insert into public.payments (id, due_id, amount_minor, currency, method, paid_at, collected_by, idempotency_key) values
  ('adadadad-0000-0000-0000-000000000099', 'acacacac-0000-0000-0000-000000000001', 10000, 'EGP', 'instapay', now(), 'aaaaaaaa-0000-0000-0000-000000000001', 'demo-payment-001');

-- ---------------------------------------------------------------------------
-- financial_holds
-- ---------------------------------------------------------------------------
insert into public.financial_holds (id, enrollment_id, reason_code, set_by) values
  ('fafafafa-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000003', 'demo_hold', 'aaaaaaaa-0000-0000-0000-000000000001');

-- ---------------------------------------------------------------------------
-- guardian_links
-- ---------------------------------------------------------------------------
insert into public.guardian_links (id, guardian_id, student_id, verified_by) values
  ('bcbcbcbc-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001');

-- ---------------------------------------------------------------------------
-- supervisor_grants (course scope)
-- ---------------------------------------------------------------------------
insert into public.supervisor_grants (id, supervisor_id, permission_key, scope_type, scope_id, granted_by) values
  ('cdcdcdcd-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000002', 'demo.review', 'course', 'cccccccc-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001');

-- ---------------------------------------------------------------------------
-- notifications + notification_outbox
-- ---------------------------------------------------------------------------
insert into public.notifications (id, recipient_id, notification_type, payload, delivery_status) values
  ('dcdcdcdc-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000004', 'demo.info', '{"message":"Demo notification 001"}'::jsonb, 'queued'),
  ('dcdcdcdc-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000005', 'demo.info', '{"message":"Demo notification 002"}'::jsonb, 'queued');

insert into public.notification_outbox (id, recipient_id, template_key, channel, payload, idempotency_key, status) values
  ('dededede-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000004', 'demo.template', 'email', '{"message":"Demo outbox 001"}'::jsonb, 'demo-outbox-001', 'queued'),
  ('dededede-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000005', 'demo.template', 'in_app', '{"message":"Demo outbox 002"}'::jsonb, 'demo-outbox-002', 'queued');

-- ---------------------------------------------------------------------------
-- trainer_applications
-- ---------------------------------------------------------------------------
insert into public.trainer_applications (admission_id, applicant_name_ciphertext, contact_ciphertext, experience_summary_ciphertext, document_object_keys) values
  ('adadadad-0000-0000-0000-000000000002', '\x'::bytea, '\x'::bytea, '\x'::bytea, '{}');

-- ---------------------------------------------------------------------------
-- waitlist_requests
-- ---------------------------------------------------------------------------
insert into public.waitlist_requests (id, enrollment_id, status, admin_note) values
  ('efefefef-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000003', 'waiting', 'Demo waitlist note');

-- ---------------------------------------------------------------------------
-- student_blocks (1)
-- ---------------------------------------------------------------------------
insert into public.student_blocks (id, national_id_lookup_hmac, reason_code, blocked_by) values
  ('fbfbfbfb-0000-0000-0000-000000000001', '\x00'::bytea, 'demo_block', 'aaaaaaaa-0000-0000-0000-000000000001');

commit;
