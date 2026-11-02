-- TKA-Egypt conceptual schema starter. NOT production-ready.
-- Apply only after review, Supabase local testing, and RLS policy completion.
create extension if not exists pgcrypto;

create type public.app_role as enum ('student','guardian','trainer','supervisor','admin');
create type public.admission_kind as enum ('student_course','trainer_application');
create type public.admission_status as enum ('pending','approved','rejected','withdrawn');
create type public.course_mode as enum ('approval_required','free');
create type public.enrollment_status as enum ('pending','active','completed','withdrawn','suspended');
create type public.attendance_status as enum ('present','absent','excused');
create type public.subscription_period as enum ('monthly','quarterly','semiannual','annual');
create type public.payment_method as enum ('instapay','wallet','bank_transfer','branch_cash');
create type public.account_status as enum ('pending','active','suspended','disabled','closed');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete restrict,
  display_name text not null,
  preferred_locale text not null default 'ar',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Sensitive identity/contact fields must be written only by a trusted function.
-- id_number_ciphertext uses envelope encryption; id_number_lookup_hmac uses a
-- separate key. Never expose this table through the public Data API.
create table public.student_private_data (
  student_id uuid primary key references auth.users(id) on delete restrict,
  national_id_ciphertext bytea not null,
  national_id_lookup_hmac bytea not null unique,
  date_of_birth date not null,
  address_ciphertext bytea,
  guardian_phone_ciphertext bytea,
  whatsapp_ciphertext bytea,
  contact_email_ciphertext bytea,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_roles (
  user_id uuid not null references auth.users(id) on delete restrict,
  role public.app_role not null,
  granted_by uuid references auth.users(id) on delete restrict,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key (user_id, role, granted_at)
);

create table public.account_states (
  user_id uuid not null references auth.users(id) on delete restrict,
  status public.account_status not null,
  changed_by uuid references auth.users(id) on delete restrict,
  reason_code text,
  changed_at timestamptz not null default now(),
  primary key (user_id, changed_at)
);
create index account_states_latest on public.account_states(user_id, changed_at desc);

-- National-ID block list uses the same keyed lookup index and never stores
-- the clear identifier. Access is server-only; reason is internal metadata.
create table public.student_blocks (
  id uuid primary key default gen_random_uuid(),
  national_id_lookup_hmac bytea not null,
  reason_code text not null,
  blocked_by uuid not null references auth.users(id) on delete restrict,
  blocked_at timestamptz not null default now(),
  lifted_by uuid references auth.users(id) on delete restrict,
  lifted_at timestamptz,
  check ((lifted_at is null and lifted_by is null) or (lifted_at is not null and lifted_by is not null))
);
create unique index one_active_block_per_national_id
  on public.student_blocks(national_id_lookup_hmac) where lifted_at is null;

create table public.supervisor_grants (
  id uuid primary key default gen_random_uuid(),
  supervisor_id uuid not null references auth.users(id) on delete restrict,
  permission_key text not null,
  scope_type text not null check (scope_type in ('all','course','group','admissions')),
  scope_id uuid,
  granted_by uuid not null references auth.users(id) on delete restrict,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  check ((scope_type = 'all' and scope_id is null) or (scope_type <> 'all'))
);

create table public.programs (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  published boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  program_id uuid references public.programs(id) on delete restrict,
  slug text not null unique,
  title text not null,
  mode public.course_mode not null,
  published boolean not null default false,
  min_age integer check (min_age is null or min_age >= 0),
  max_age integer,
  check (min_age is null or max_age is null or max_age >= min_age),
  created_at timestamptz not null default now()
);

create table public.admissions (
  id uuid primary key default gen_random_uuid(),
  applicant_user_id uuid references auth.users(id) on delete restrict,
  kind public.admission_kind not null,
  course_id uuid references public.courses(id) on delete restrict,
  status public.admission_status not null default 'pending',
  submitted_by uuid references auth.users(id) on delete restrict,
  reviewed_by uuid references auth.users(id) on delete restrict,
  reviewed_at timestamptz,
  rejection_reason_code text,
  applicant_data_ciphertext bytea,
  correction_token_hash text,
  correction_expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind <> 'student_course' or course_id is not null)
);

create table public.trainer_applications (
  admission_id uuid primary key references public.admissions(id) on delete restrict,
  applicant_name_ciphertext bytea not null,
  contact_ciphertext bytea not null,
  experience_summary_ciphertext bytea,
  document_object_keys text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table public.enrollments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references auth.users(id) on delete restrict,
  course_id uuid not null references public.courses(id) on delete restrict,
  admission_id uuid references public.admissions(id) on delete restrict,
  status public.enrollment_status not null default 'pending',
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index one_open_enrollment_per_student_course
  on public.enrollments(student_id, course_id)
  where status in ('pending','active','suspended');

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete restrict,
  code text not null unique,
  level_name text not null,
  planned_lessons integer not null check (planned_lessons > 0),
  lesson_minutes integer not null check (lesson_minutes > 0),
  status text not null default 'open' check (status in ('open','in_progress','closed')),
  private_study boolean not null default false,
  start_override_reason text,
  start_override_by uuid references auth.users(id) on delete restrict,
  start_override_at timestamptz,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  check ((start_override_reason is null and start_override_by is null and start_override_at is null) or
         (start_override_reason is not null and start_override_by is not null and start_override_at is not null))
);

create table public.waitlist_requests (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.enrollments(id) on delete restrict,
  status text not null default 'waiting' check (status in ('waiting','cancelled','placed')),
  admin_note text,
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  cancelled_by uuid references auth.users(id) on delete restrict,
  placed_at timestamptz,
  placed_by uuid references auth.users(id) on delete restrict
);

create table public.group_memberships (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete restrict,
  enrollment_id uuid not null references public.enrollments(id) on delete restrict,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  assigned_by uuid not null references auth.users(id) on delete restrict
);
create unique index one_active_group_membership_per_enrollment
  on public.group_memberships(enrollment_id) where ended_at is null;

create table public.trainer_assignments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete restrict,
  trainer_id uuid not null references auth.users(id) on delete restrict,
  subject text not null,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  assigned_by uuid not null references auth.users(id) on delete restrict
);

create table public.guardian_links (
  id uuid primary key default gen_random_uuid(),
  guardian_id uuid not null references auth.users(id) on delete restrict,
  student_id uuid not null references auth.users(id) on delete restrict,
  verified_by uuid not null references auth.users(id) on delete restrict,
  verified_at timestamptz not null default now(),
  revoked_at timestamptz,
  check (guardian_id <> student_id)
);
create unique index one_active_guardian_link
  on public.guardian_links(guardian_id) where revoked_at is null;

create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete restrict,
  trainer_assignment_id uuid not null references public.trainer_assignments(id) on delete restrict,
  starts_at timestamptz,
  ended_at timestamptz,
  meeting_url text,
  status text not null default 'scheduled' check (status in ('scheduled','live','ended','cancelled')),
  created_at timestamptz not null default now()
);

create table public.attendance_records (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons(id) on delete restrict,
  student_id uuid not null references auth.users(id) on delete restrict,
  status public.attendance_status not null,
  excused_before_lesson boolean not null default false,
  submitted_by uuid not null references auth.users(id) on delete restrict,
  submitted_at timestamptz not null default now(),
  unique (lesson_id, student_id)
);

create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.enrollments(id) on delete restrict,
  trainer_id uuid not null references auth.users(id) on delete restrict,
  score numeric(5,2) not null check (score >= 0 and score <= 100),
  component_scores jsonb not null default '{}'::jsonb,
  is_final boolean not null default false,
  approved_at timestamptz not null default now(),
  components_version text not null,
  notes_private text,
  created_at timestamptz not null default now()
);

create table public.assessment_letters (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments(id) on delete restrict,
  student_id uuid not null references auth.users(id) on delete restrict,
  document_object_key text,
  channel text not null check (channel in ('email','whatsapp')),
  sent_by uuid not null references auth.users(id) on delete restrict,
  sent_at timestamptz,
  delivery_status text not null default 'queued' check (delivery_status in ('queued','sent','failed')),
  created_at timestamptz not null default now()
);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.enrollments(id) on delete restrict,
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null,
  period public.subscription_period not null,
  starts_on date not null,
  ends_on date,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table public.dues (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.subscriptions(id) on delete restrict,
  due_on date not null,
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null,
  created_at timestamptz not null default now(),
  unique (subscription_id, due_on)
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  due_id uuid not null unique references public.dues(id) on delete restrict,
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null,
  method public.payment_method not null,
  paid_at timestamptz not null,
  collected_by uuid not null references auth.users(id) on delete restrict,
  idempotency_key text not null unique,
  created_at timestamptz not null default now()
);

create table public.financial_holds (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.enrollments(id) on delete restrict,
  reason_code text not null,
  set_by uuid not null references auth.users(id) on delete restrict,
  set_at timestamptz not null default now(),
  lifted_by uuid references auth.users(id) on delete restrict,
  lifted_at timestamptz,
  lift_reason_code text,
  check ((lifted_at is null and lifted_by is null) or (lifted_at is not null and lifted_by is not null))
);
create unique index one_active_financial_hold_per_enrollment
  on public.financial_holds(enrollment_id) where lifted_at is null;

create table public.certificates (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references auth.users(id) on delete restrict,
  enrollment_id uuid not null references public.enrollments(id) on delete restrict,
  qualifying_assessment_id uuid not null references public.assessments(id) on delete restrict,
  course_id uuid not null references public.courses(id) on delete restrict,
  certificate_number text unique,
  issued_at timestamptz,
  grade text,
  document_url text,
  external_status text not null default 'pending' check (external_status in ('pending','sent','confirmed','failed')),
  idempotency_key text not null unique,
  issued_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (student_id, course_id)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete restrict,
  notification_type text not null,
  payload jsonb not null default '{}'::jsonb,
  delivery_status text not null default 'queued' check (delivery_status in ('queued','sent','failed')),
  created_at timestamptz not null default now(),
  delivered_at timestamptz
);

create table public.audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete restrict,
  action_key text not null,
  subject_type text not null,
  subject_id uuid,
  occurred_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb
);

create table public.audit_archive (
  id uuid primary key default gen_random_uuid(),
  original_event_id uuid not null unique,
  actor_id uuid references auth.users(id) on delete restrict,
  action_key text not null,
  subject_type text not null,
  subject_id uuid,
  occurred_at timestamptz not null,
  archived_at timestamptz not null default now(),
  archived_by uuid not null references auth.users(id) on delete restrict,
  metadata jsonb not null default '{}'::jsonb
);

create table public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete restrict,
  template_key text not null,
  channel text not null check (channel in ('email','whatsapp','in_app')),
  payload jsonb not null default '{}'::jsonb,
  idempotency_key text not null unique,
  status text not null default 'queued' check (status in ('queued','processing','sent','failed')),
  attempts integer not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz,
  last_error_code text,
  created_at timestamptz not null default now(),
  delivered_at timestamptz
);

-- Enable RLS on every exposed/public table. No policies are intentionally
-- supplied in this starter; access remains denied until reviewed policies exist.
alter table public.profiles enable row level security;
alter table public.student_private_data enable row level security;
alter table public.user_roles enable row level security;
alter table public.account_states enable row level security;
alter table public.student_blocks enable row level security;
alter table public.supervisor_grants enable row level security;
alter table public.programs enable row level security;
alter table public.courses enable row level security;
alter table public.admissions enable row level security;
alter table public.trainer_applications enable row level security;
alter table public.enrollments enable row level security;
alter table public.groups enable row level security;
alter table public.waitlist_requests enable row level security;
alter table public.group_memberships enable row level security;
alter table public.trainer_assignments enable row level security;
alter table public.guardian_links enable row level security;
alter table public.lessons enable row level security;
alter table public.attendance_records enable row level security;
alter table public.assessments enable row level security;
alter table public.assessment_letters enable row level security;
alter table public.subscriptions enable row level security;
alter table public.dues enable row level security;
alter table public.payments enable row level security;
alter table public.financial_holds enable row level security;
alter table public.certificates enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_events enable row level security;
alter table public.audit_archive enable row level security;
alter table public.notification_outbox enable row level security;

-- Intentionally no broad grants or RLS policies here. Policies must be added
-- after function/grant design and negative tests; deny access by default.
