-- ===========================================================================
-- CERTIFICATE SERIES AND ISSUANCE
-- Owner-approved 2026-12-24, relayed by Rodaina. Continues
-- 20261256000000_evaluation_scale_and_certificate_numbering.sql.
-- ===========================================================================
-- The rules this migration puts in the database:
--   * one series row per series, and the next number is taken from it under
--     that row's lock, inside the issuing transaction. A rollback returns the
--     number, so a failed issue cannot leave a gap; two concurrent issues
--     cannot take the same number;
--   * the series seeds from the highest number that exists in the data, so the
--     first number it hands out is the number after the last one actually used;
--   * one issued certificate per student, course and level;
--   * a re-issue keeps the original row and its number, issues a new number and
--     records both numbers and the reason in audit_events;
--   * a certificate cannot exist without a complete, approved, final
--     assessment recorded against a registered evaluation scale.
--
-- The trainer series is created and seeded (500001 upward) and the allocator
-- supports it. Nothing issues from it: what qualifies a trainer certificate and
-- who issues it is a decision the owner has not made yet, and this migration
-- does not invent one.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. The series
-- ---------------------------------------------------------------------------
create table public.certificate_series (
  series text primary key,
  last_number bigint not null,
  width integer not null default 6,
  updated_at timestamptz not null default now(),
  constraint certificate_series_known check (series in ('student', 'trainer')),
  constraint certificate_series_last_number check (last_number >= 0),
  constraint certificate_series_width check (width between 4 and 10)
);

comment on table public.certificate_series is
  'The last number handed out per certificate series. The next number is last_number + 1, taken under this row''s lock inside the issuing transaction.';
comment on column public.certificate_series.last_number is
  'Highest number in use in this series. Seeded from the highest number found in the data at migration time, not from a quoted figure.';

alter table public.certificate_series enable row level security;
alter table public.certificate_series force row level security;
revoke all on table public.certificate_series from anon, authenticated;

-- The seed reads the data. Student numbers are the six-digit 400xxx range,
-- trainer numbers the 500xxx range; the legacy sheet rows count, because those
-- numbers are printed on paper and can never be handed out again.
insert into public.certificate_series (series, last_number, width)
select
  'student',
  greatest(
    400000,
    coalesce((
      select max(l.serial::bigint) from public.legacy_certificates l
       where l.serial ~ '^[0-9]{4,10}$' and l.serial::bigint between 400000 and 499999
    ), 0),
    coalesce((
      select max(c.certificate_number::bigint) from public.certificates c
       where c.certificate_number ~ '^[0-9]{4,10}$'
         and c.certificate_number::bigint between 400000 and 499999
    ), 0)
  ),
  6;

-- The trainer series does not start empty. Four trainer certificates were issued
-- outside this database on 2026-10-21, reported by the academy on 2026-12-24:
--   500001 (trainer certificate issued 2026-10-21, held outside this system)
--   500002 (trainer certificate issued 2026-10-21, held outside this system)
--   500003 (trainer certificate issued 2026-10-21, held outside this system)
--   500004 (trainer certificate issued 2026-10-21, held outside this system)
-- They are not rows here and never will be: there is no trainer certificate
-- path in this database. They are recorded so the seed starts after the last
-- number that exists in the world, at 500005 next, instead of at the floor.
insert into public.certificate_series (series, last_number, width)
select
  'trainer',
  greatest(
    500004,
    coalesce((
      select max(l.serial::bigint) from public.legacy_certificates l
       where l.serial ~ '^[0-9]{4,10}$' and l.serial::bigint between 500000 and 599999
    ), 0),
    coalesce((
      select max(c.certificate_number::bigint) from public.certificates c
       where c.certificate_number ~ '^[0-9]{4,10}$'
         and c.certificate_number::bigint between 500000 and 599999
    ), 0)
  ),
  6;

-- The seed above reads the data that exists when this migration runs. The
-- paper-era rows are imported separately (docs/certificate-verification-
-- activation.md, step 3), and the import may run after this migration, so the
-- series also follows a legacy serial written later. Without this, an import
-- after the migration would leave the series behind the printed paper and the
-- next certificate could take a number that is already on a wall.
create or replace function private.legacy_certificate_advances_series()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_number bigint;
  v_series text;
begin
  if new.serial is null or new.serial !~ '^[0-9]{4,10}$' then
    return new;
  end if;

  v_number := new.serial::bigint;
  v_series := case
                when v_number between 400000 and 499999 then 'student'
                when v_number between 500000 and 599999 then 'trainer'
                else null
              end;
  if v_series is null then
    return new;
  end if;

  update public.certificate_series s
     set last_number = greatest(s.last_number, v_number),
         updated_at = now()
   where s.series = v_series
     and s.last_number < v_number;

  return new;
end;
$$;

revoke all on function private.legacy_certificate_advances_series() from public;

drop trigger if exists legacy_certificates_advance_series on public.legacy_certificates;
create trigger legacy_certificates_advance_series
  after insert or update of serial on public.legacy_certificates
  for each row execute function private.legacy_certificate_advances_series();

-- The only allocation path. One statement, so the row lock serialises every
-- concurrent issuer: the second caller waits, then reads the number the first
-- one committed. It is SECURITY DEFINER and executable by nobody, because a
-- number handed out and then never used is a gap. Only the issuing functions
-- below call it, inside their own transaction.
create or replace function private.allocate_certificate_number(p_series text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_next bigint;
  v_width integer;
begin
  if p_series is null or p_series not in ('student', 'trainer') then
    raise exception 'unknown certificate series' using errcode = '22023';
  end if;

  update public.certificate_series s
     set last_number = s.last_number + 1,
         updated_at = now()
   where s.series = p_series
  returning s.last_number, s.width into v_next, v_width;

  if v_next is null then
    raise exception 'certificate series % is not configured', p_series using errcode = '55000';
  end if;

  return lpad(v_next::text, v_width, '0');
end;
$$;

revoke all on function private.allocate_certificate_number(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. What a certificate row now carries
-- ---------------------------------------------------------------------------
alter table public.certificates
  add column series text not null default 'student',
  add column level_name text,
  add column printed_name text,
  add column status text not null default 'issued',
  add column supersedes_id uuid references public.certificates(id) on delete restrict,
  add column superseded_at timestamptz,
  add constraint certificates_series_known check (series in ('student', 'trainer')),
  add constraint certificates_status_known check (status in ('issued', 'superseded', 'revoked')),
  add constraint certificates_supersede_state check (
    case status
      when 'issued' then superseded_at is null
      when 'superseded' then superseded_at is not null
      else true
    end
  ),
  add constraint certificates_no_self_supersede check (supersedes_id is null or supersedes_id <> id),
  -- The printed name is the name as it appears on the certificate, in English.
  -- Letters, spaces, dots, hyphens and apostrophes only; no digits, no Arabic.
  add constraint certificates_printed_name_english check (
    printed_name is null or printed_name ~ '^[A-Za-z][A-Za-z .,''-]{1,79}$'
  );

comment on column public.certificates.level_name is
  'The level the certificate is for, taken from the assessment''s group. Never supplied by a caller: a trigger derives it.';
comment on column public.certificates.printed_name is
  'The student name exactly as printed on the certificate, in English, captured at issuance.';
comment on column public.certificates.status is
  'issued: the certificate in force. superseded: replaced by a later certificate, kept with its own number. revoked: withdrawn.';

-- Existing rows predate level capture. Their level is the level of the group
-- their qualifying assessment belongs to, so it is derived rather than guessed.
update public.certificates c
   set level_name = g.level_name
  from public.assessments a
  join public.groups g on g.id = a.group_id
 where a.id = c.qualifying_assessment_id
   and c.level_name is null;

-- One certificate per student per level replaces one per student per course:
-- a student who finishes the next level of the same course earns a second
-- certificate, and the first one stays.
alter table public.certificates drop constraint if exists certificates_student_id_course_id_key;

create unique index one_issued_certificate_per_student_course_level
  on public.certificates (student_id, course_id, level_name)
  where status = 'issued';

-- ---------------------------------------------------------------------------
-- 3. The three before-insert steps, in this order
-- ---------------------------------------------------------------------------
-- a. The number. Taken from the series; a number supplied by an import is
--    accepted only if it moves the series forward (so the next allocation
--    cannot collide with it) or is below it (history). The issuing function
--    never supplies one.
create or replace function private.assign_certificate_number()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_number text := btrim(coalesce(new.certificate_number, ''));
begin
  if v_number = '' then
    new.certificate_number := private.allocate_certificate_number(coalesce(new.series, 'student'));
    return new;
  end if;

  if v_number ~ '^[0-9]{4,10}$' then
    update public.certificate_series s
       set last_number = greatest(s.last_number, v_number::bigint),
           updated_at = now()
     where s.series = coalesce(new.series, 'student')
       and s.last_number < v_number::bigint;
  end if;

  return new;
end;
$$;

revoke all on function private.assign_certificate_number() from public;

drop trigger if exists certificates_a_assign_number on public.certificates;
create trigger certificates_a_assign_number
  before insert on public.certificates
  for each row execute function private.assign_certificate_number();

-- b. The level and the printed name. The level comes from the assessment's
--    group; a caller that supplies a different one is refused rather than
--    silently overridden.
create or replace function private.prepare_certificate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_level text;
begin
  select g.level_name into v_level
    from public.assessments a
    join public.groups g on g.id = a.group_id
   where a.id = new.qualifying_assessment_id;

  if v_level is null or btrim(v_level) = '' then
    raise exception 'the assessment has no group level, so the certificate has no level'
      using errcode = '23514';
  end if;

  if new.level_name is null or btrim(new.level_name) = '' then
    new.level_name := v_level;
  elsif new.level_name <> v_level then
    raise exception 'the certificate level does not match the level of the assessment group'
      using errcode = '23514';
  end if;

  if new.printed_name is not null then
    new.printed_name := btrim(regexp_replace(new.printed_name, '\s+', ' ', 'g'));
  end if;

  return new;
end;
$$;

revoke all on function private.prepare_certificate() from public;

drop trigger if exists certificates_b_prepare on public.certificates;
create trigger certificates_b_prepare
  before insert on public.certificates
  for each row execute function private.prepare_certificate();

-- c. Eligibility. Replaces the earlier assessment-only check: the assessment
--    must also carry complete component scores for a registered scale, because
--    no certificate is issued without the required assessments being complete.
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
  v_components jsonb;
  v_version text;
  v_problem text;
begin
  select a.approved_at, a.score, a.is_final, a.component_scores, a.components_version
    into v_approved_at, v_score, v_is_final, v_components, v_version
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

  v_problem := private.evaluation_components_problem(v_components, v_version);
  if v_problem is not null then
    raise exception 'certificate refused: %', v_problem using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function private.verify_certificate_assessment() from public;

drop trigger if exists certificates_verify_assessment on public.certificates;
create trigger certificates_verify_assessment
  before insert or update on public.certificates
  for each row execute function private.verify_certificate_assessment();

-- ---------------------------------------------------------------------------
-- 4. Issuing
-- ---------------------------------------------------------------------------
-- The number is the database's. The caller supplies the assessment and the
-- English name to print, and nothing else.
create or replace function public.issue_certificate(
  p_assessment_id uuid,
  p_printed_name text
) returns table (certificate_id uuid, certificate_number text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_assessment record;
  v_existing uuid;
  v_cert_id uuid;
  v_number text;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;

  if p_printed_name is null or btrim(p_printed_name) = '' then
    raise exception 'the name to print on the certificate is required' using errcode = '22023';
  end if;

  select a.id, a.student_id, a.course_id, a.enrollment_id, a.score, a.is_final, a.approved_at
    into v_assessment
    from public.assessments a
   where a.id = p_assessment_id;

  if not found then raise exception 'assessment not found'; end if;

  if not (
        public.is_admin()
        or public.has_grant(v_actor, 'certificates.issue', 'all', null)
        or public.has_grant(v_actor, 'certificates.issue', 'course', v_assessment.course_id)
      ) then
    raise exception 'not authorized';
  end if;

  if v_assessment.approved_at is null then raise exception 'assessment not approved'; end if;
  if v_assessment.is_final is not true then raise exception 'assessment not final'; end if;
  if v_assessment.score < 75 then raise exception 'assessment score below 75'; end if;

  -- One issued certificate per student, course and level. The level is the
  -- group's, so the check and the unique index use the same value.
  select c.id into v_existing
    from public.certificates c
    join public.assessments a on a.id = p_assessment_id
    join public.groups g on g.id = a.group_id
   where c.student_id = v_assessment.student_id
     and c.course_id = v_assessment.course_id
     and c.level_name = g.level_name
     and c.status = 'issued';

  if v_existing is not null then
    raise exception 'a certificate for this student, course and level is already issued; a re-issue is a documented replacement'
      using errcode = '23505';
  end if;

  insert into public.certificates (
    student_id, enrollment_id, qualifying_assessment_id, course_id,
    issued_at, grade,
    qualifying_assessment_score, qualifying_assessment_is_final,
    idempotency_key, issued_by, printed_name, series
  ) values (
    v_assessment.student_id, v_assessment.enrollment_id, v_assessment.id, v_assessment.course_id,
    now(), null,
    v_assessment.score, v_assessment.is_final,
    'issue:' || v_assessment.id::text, v_actor, btrim(p_printed_name), 'student'
  )
  returning id, certificates.certificate_number into v_cert_id, v_number;

  perform public.log_audit_event('certificates.issue', 'certificate', v_cert_id, '{}'::jsonb);

  return query select v_cert_id, v_number;
end;
$$;

revoke all on function public.issue_certificate(uuid, text) from public;
grant execute on function public.issue_certificate(uuid, text) to authenticated;

-- The number now belongs to the database. The signature that took one from the
-- caller is retired so nothing can inject a serial.
revoke all on function public.issue_certificate(uuid, uuid, text) from public, anon, authenticated;
drop function if exists public.issue_certificate(uuid, uuid, text);
drop function if exists public.issue_certificate(uuid, uuid);

-- Bulk issuance cannot supply the English name each certificate must print, so
-- it would have to invent one. It is retired with the number-taking signature.
revoke all on function public.issue_certificates_for_group(uuid) from public, anon, authenticated;
drop function if exists public.issue_certificates_for_group(uuid);

-- ---------------------------------------------------------------------------
-- 5. Re-issue
-- ---------------------------------------------------------------------------
-- A re-issue never edits and never deletes the original. The original keeps its
-- number and is marked superseded; the replacement carries a new number and
-- points at what it replaced; the audit log records both numbers and the reason.
create or replace function public.reissue_certificate(
  p_certificate_id uuid,
  p_reason text,
  p_printed_name text default null
) returns table (certificate_id uuid, certificate_number text, superseded_number text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_original record;
  v_new_id uuid;
  v_new_number text;
  v_name text;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if v_actor is null then raise exception 'not authenticated'; end if;

  select c.id, c.student_id, c.enrollment_id, c.qualifying_assessment_id, c.course_id,
         c.certificate_number, c.level_name, c.printed_name, c.status,
         c.qualifying_assessment_score, c.qualifying_assessment_is_final
    into v_original
    from public.certificates c
   where c.id = p_certificate_id;

  if not found then raise exception 'certificate not found'; end if;

  if not (
        public.is_admin()
        or public.has_grant(v_actor, 'certificates.issue', 'all', null)
        or public.has_grant(v_actor, 'certificates.issue', 'course', v_original.course_id)
      ) then
    raise exception 'not authorized';
  end if;

  if v_original.status <> 'issued' then
    raise exception 'only a certificate in force can be replaced; this one is already %', v_original.status
      using errcode = '55000';
  end if;

  if v_reason = '' then
    raise exception 'a re-issue needs a reason, which is written to the audit log' using errcode = '22023';
  end if;
  if length(v_reason) > 200 then
    raise exception 'the re-issue reason is longer than 200 characters' using errcode = '22023';
  end if;
  v_reason := regexp_replace(v_reason, '[[:cntrl:]]', ' ', 'g');

  v_name := btrim(coalesce(nullif(btrim(coalesce(p_printed_name, '')), ''), v_original.printed_name));
  if v_name = '' then
    raise exception 'the name to print on the certificate is required' using errcode = '22023';
  end if;

  -- The original is marked first so the one-issued-per-level index is free for
  -- the replacement in the same transaction.
  update public.certificates c
     set status = 'superseded',
         superseded_at = now()
   where c.id = v_original.id
     and c.status = 'issued';

  insert into public.certificates (
    student_id, enrollment_id, qualifying_assessment_id, course_id,
    issued_at, grade,
    qualifying_assessment_score, qualifying_assessment_is_final,
    idempotency_key, issued_by, printed_name, series, level_name, supersedes_id
  ) values (
    v_original.student_id, v_original.enrollment_id, v_original.qualifying_assessment_id,
    v_original.course_id,
    now(), null,
    v_original.qualifying_assessment_score, v_original.qualifying_assessment_is_final,
    'reissue:' || gen_random_uuid()::text, v_actor, v_name, 'student',
    v_original.level_name, v_original.id
  )
  returning id, certificates.certificate_number into v_new_id, v_new_number;

  insert into public.audit_events (actor_id, action_key, subject_type, subject_id, metadata)
  values (
    v_actor,
    'certificates.reissue',
    'certificate',
    v_new_id,
    jsonb_build_object(
      'replaces_certificate_id', v_original.id,
      'replaces_number', v_original.certificate_number,
      'new_number', v_new_number,
      'reason', v_reason
    )
  );

  return query select v_new_id, v_new_number, v_original.certificate_number;
end;
$$;

revoke all on function public.reissue_certificate(uuid, text, text) from public;
grant execute on function public.reissue_certificate(uuid, text, text) to authenticated;

commit;
