-- ===========================================================================
-- REGISTRATION MODEL: study mode, privacy, school grade, the Arabic name, the
-- duplicate key, private student photos, and the students-sheet outbox
-- ===========================================================================
-- Implements the schema half of the approved registration plan (rev 7,
-- 2026-12-20). The form patch (1), the public intake (1b), photo storage (2),
-- the post-approval step (3) and the students-sheet sync (4) all read from this
-- migration; none of them adds a column of its own.
--
-- What it adds, and why each piece exists:
--   * admissions.study_mode / study_privacy - the family's two choices. Plain
--     columns, not sealed fields: neither is personal data, the workflow acts on
--     both server-side (assignment, refusal), and the students sheet reads them
--     per row.
--   * admissions.school_grade - a code, not a label. The list of grades is still
--     with the owner (D12), so the column carries a format rule and not an
--     enumeration: approving the list needs no migration, and the field ships as
--     its own small patch (1c).
--   * admissions.duplicate_key_hmac - an HMAC of guardian phone, date of birth
--     and the normalised name, unique over open applications only, so a refresh
--     or a double tap cannot create a second application while a genuine
--     re-application after a rejection still can.
--   * profiles.display_name_ar - the Arabic name the owner asked for
--     (2026-12-20 05:56). display_name keeps the English name and every existing
--     screen keeps reading it unchanged.
--   * groups.mode - a group is online or offline, so the assignment can check
--     the family's choice against the group the student is placed in.
--   * admissions_config.offline_open - the second gate, the same single-row shape
--     as `accepting`. Offline is refused server-side until the owner opens it;
--     the form still shows the option, marked not available.
--   * student_media - one row per stored student photo: the object key, its
--     verified type and size, and who uploaded it. No name, no phone, no national
--     ID in the key. It cannot live in student_private_data, whose ciphertext
--     column is NOT NULL and whose row cannot exist before the national ID does.
--   * the private `student-photos` bucket, public = false, created here so that
--     activation does not depend on someone remembering a dashboard step.
--   * students_sheet_outbox - one row per event to send to the students sheet,
--     with attempts, the last error code and the next attempt. Identifiers only:
--     no payload, no name, no number, ever.
--
-- What it does NOT do: it flips no gate (accepting stays false, offline_open
-- starts false), grants no client a write path, adds no plaintext national ID,
-- and creates no policy that lets a browser reach a child's photo.
--
-- Idempotent: every statement is guarded or uses "if not exists" semantics.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. admissions: the two preferences, the grade code, the duplicate key
-- ---------------------------------------------------------------------------
alter table public.admissions
  add column if not exists study_mode text not null default 'online',
  add column if not exists study_privacy text not null default 'group',
  add column if not exists school_grade text,
  add column if not exists duplicate_key_hmac bytea;

comment on column public.admissions.study_mode is
  'online | offline. offline is accepted only while admissions_config.offline_open is true; the refusal is enforced in the submit function, not by this column.';
comment on column public.admissions.study_privacy is
  'group | private. Mirrors groups.private_study so the assignment can honour it.';
comment on column public.admissions.school_grade is
  'Stable grade code (kg-1, primary-2, out-of-school, ...). The approved list arrives with D12; this column deliberately holds a format rule, not an enumeration, so approving the list needs no migration.';
comment on column public.admissions.duplicate_key_hmac is
  'HMAC-SHA256 over guardian phone, date of birth and the normalised name. Never reversible, never logged, never returned. Unique over pending applications only.';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'admissions_study_mode_allowed'
  ) then
    alter table public.admissions
      add constraint admissions_study_mode_allowed
      check (study_mode in ('online', 'offline'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'admissions_study_privacy_allowed'
  ) then
    alter table public.admissions
      add constraint admissions_study_privacy_allowed
      check (study_privacy in ('group', 'private'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'admissions_school_grade_format'
  ) then
    alter table public.admissions
      add constraint admissions_school_grade_format
      check (school_grade is null or school_grade ~ '^[a-z][a-z0-9-]{1,19}$');
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'admissions_duplicate_key_shape'
  ) then
    alter table public.admissions
      add constraint admissions_duplicate_key_shape
      check (duplicate_key_hmac is null or octet_length(duplicate_key_hmac) = 32);
  end if;
end;
$$;

-- Open applications only: a rejected or withdrawn application releases its key,
-- so a family that applies again after a rejection is not refused for having
-- tried before.
create unique index if not exists one_open_application_per_duplicate_key
  on public.admissions (duplicate_key_hmac)
  where status = 'pending' and duplicate_key_hmac is not null;

-- ---------------------------------------------------------------------------
-- 2. The student record: the Arabic name beside the English one
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column if not exists display_name_ar text;

comment on column public.profiles.display_name_ar is
  'The student name in Arabic, kept for records and internal follow-up. display_name keeps the English name, which is what certificates print (D13, 2026-12-20).';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_display_name_ar_format'
  ) then
    alter table public.profiles
      add constraint profiles_display_name_ar_format
      check (
        display_name_ar is null
        or (
          char_length(btrim(display_name_ar)) between 5 and 80
          -- Arabic letters, the space and the hyphen only: no Latin letters and
          -- no digits, Western or Arabic-Indic, which is the rule the form
          -- applies before it submits.
          and display_name_ar !~ '[A-Za-z0-9\u0660-\u0669\u06F0-\u06F9]'
        )
      );
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. groups: online or offline, so the assignment can check the choice
-- ---------------------------------------------------------------------------
alter table public.groups
  add column if not exists mode text not null default 'online';

comment on column public.groups.mode is
  'online | offline. Checked against admissions.study_mode when a student is placed in a group.';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'groups_mode_allowed'
  ) then
    alter table public.groups
      add constraint groups_mode_allowed
      check (mode in ('online', 'offline'));
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. The second gate: offline study stays refused until the owner opens it
-- ---------------------------------------------------------------------------
alter table public.admissions_config
  add column if not exists offline_open boolean not null default false;

comment on column public.admissions_config.offline_open is
  'Offline study registrations are refused while this is false. The form shows the option and marks it not available; the submit function refuses it independently. Opening it is the owner''s decision, one UPDATE, no deploy.';

create or replace function public.admissions_offline_open() returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select offline_open from public.admissions_config where id = 1), false);
$$;

revoke all on function public.admissions_offline_open() from public;
grant execute on function public.admissions_offline_open() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. student_media: the photo is a storage object, never a row of personal data
-- ---------------------------------------------------------------------------
create table if not exists public.student_media (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references auth.users(id) on delete restrict,
  kind text not null default 'photo',
  object_key text not null,
  content_type text not null,
  byte_size integer not null,
  width_px integer not null,
  height_px integer not null,
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint student_media_kind_allowed check (kind in ('photo')),
  constraint student_media_object_key_shape
    check (object_key ~ '^students/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9._-]{1,80}$'),
  constraint student_media_content_type_allowed
    check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
  constraint student_media_byte_size_range
    check (byte_size > 0 and byte_size <= 2097152),
  constraint student_media_dimensions_range
    check (width_px between 300 and 4096 and height_px between 300 and 4096),
  constraint student_media_one_per_kind unique (student_id, kind)
);

comment on table public.student_media is
  'One row per stored student photo. The object key is students/<student-id>/<random>.<ext>: nothing about the child is in the path. Written only by the photo function, which holds the service role.';
comment on column public.student_media.object_key is
  'Storage object key in the private student-photos bucket. The students sheet gets the student id, never this key and never a signed URL, because a signed URL expires.';

create index if not exists student_media_student_idx
  on public.student_media (student_id);

alter table public.student_media enable row level security;
alter table public.student_media force row level security;

-- No client role reaches this table. The upload, the signed URL and the
-- "photo on file" answer all come from the photo function, which decides who is
-- asking before it touches storage.
revoke all on table public.student_media from anon, authenticated;
grant all on table public.student_media to service_role;

-- ---------------------------------------------------------------------------
-- 6. The private bucket
-- ---------------------------------------------------------------------------
-- Created here, guarded, so a database that has no storage schema (the local
-- test harness) still applies this migration, and a hosted project gets the
-- bucket without a manual dashboard step.
--
-- No policy is created on storage.objects, on purpose: with row level security
-- enabled and no permissive policy, only the service role can read or write
-- these objects. The photo function is the single path in and out, and it
-- issues 60-second signed URLs after checking who is asking (D8).
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'storage' and table_name = 'buckets'
  ) then
    execute $bucket$
      insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      values ('student-photos', 'student-photos', false, 2097152,
              array['image/jpeg', 'image/png', 'image/webp'])
      on conflict (id) do update
        set public = false,
            file_size_limit = 2097152,
            allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
    $bucket$;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. The students-sheet outbox: one row per event, identifiers only
-- ---------------------------------------------------------------------------
create table if not exists public.students_sheet_outbox (
  id uuid primary key default gen_random_uuid(),
  event_key text not null,
  event text not null,
  student_id uuid references auth.users(id) on delete restrict,
  admission_id uuid references public.admissions(id) on delete restrict,
  status text not null default 'pending',
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz,
  constraint students_sheet_outbox_event_key_unique unique (event_key),
  constraint students_sheet_outbox_event_key_shape
    check (event_key ~ '^[a-z_]{3,20}:[0-9a-f-]{36}$'),
  constraint students_sheet_outbox_event_allowed
    check (event in ('approved', 'data_completed', 'withdrawn')),
  constraint students_sheet_outbox_status_allowed
    check (status in ('pending', 'held', 'sent', 'failed')),
  constraint students_sheet_outbox_attempts_range check (attempts >= 0),
  constraint students_sheet_outbox_target_present
    check (student_id is not null or admission_id is not null),
  constraint students_sheet_outbox_sent_has_time
    check ((status = 'sent' and sent_at is not null) or (status <> 'sent' and sent_at is null))
);

comment on table public.students_sheet_outbox is
  'One row per event to send to the students sheet. It carries identifiers and an error code, never a payload: the row that goes to the sheet is built at send time from the sealed application, and the full national ID exists in the clear only inside the sending function, for the moment of sending.';
comment on column public.students_sheet_outbox.event_key is
  'Idempotency key, <event>:<id>. A retry cannot append a second row to the sheet because the sheet sees the same key.';
comment on column public.students_sheet_outbox.status is
  'pending | held | sent | failed. held is the approved-but-no-national-ID case: the sheet key is the national ID, so a row cannot exist before the ID does. The nightly reconciliation reports the count of held rows.';

create index if not exists students_sheet_outbox_due_idx
  on public.students_sheet_outbox (status, next_attempt_at);
create index if not exists students_sheet_outbox_student_idx
  on public.students_sheet_outbox (student_id, created_at desc);

alter table public.students_sheet_outbox enable row level security;
alter table public.students_sheet_outbox force row level security;

revoke all on table public.students_sheet_outbox from anon, authenticated;
grant all on table public.students_sheet_outbox to service_role;

-- An administrator may read the queue to answer "did this student reach the
-- sheet?". Nobody but the sync function writes it.
grant select on table public.students_sheet_outbox to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'students_sheet_outbox'
      and policyname = 'students_sheet_outbox_admin_read'
  ) then
    create policy students_sheet_outbox_admin_read on public.students_sheet_outbox
      for select to authenticated using (public.is_admin());
  end if;
end;
$$;

commit;
