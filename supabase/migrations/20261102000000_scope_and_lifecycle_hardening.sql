-- Scope and lifecycle hardening. Additive to 20261101000000_initial_data_foundation.
-- Closes backend findings DB-02 (grant scope), DB-03 (attendance lifecycle),
-- DB-05 (locale default) and DB-06 (assessment approval lifecycle) from
-- the backend security review.
--
-- Nothing here opens client access: no RLS policies, grants, RPCs, Edge
-- Functions or public projections are added. Access stays default-deny until
-- the permission matrix is owner-approved.

-- ---------------------------------------------------------------------------
-- DB-02: a grant scoped to a course or a group must name its target; a global
-- grant must not. 'admissions' is a domain-wide queue scope, so it carries no
-- target id. The semantics of admissions scope still await owner approval.
-- ---------------------------------------------------------------------------
alter table public.supervisor_grants
  drop constraint supervisor_grants_check,
  add constraint supervisor_grants_scope_target_check check (
    case scope_type
      when 'all' then scope_id is null
      when 'admissions' then scope_id is null
      else scope_id is not null
    end
  );

-- A polymorphic scope_id cannot use a foreign key, so existence is checked by
-- trigger. Enforced here because scope ids are read by later authorization
-- functions; a dangling course/group scope would silently match nothing.
create or replace function private.validate_supervisor_grant_scope()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  if new.scope_id is null then
    -- Missing targets are rejected by supervisor_grants_scope_target_check.
    return new;
  end if;

  if new.scope_type = 'course'
     and not exists (select 1 from public.courses where id = new.scope_id) then
    raise exception 'grant_scope_missing: course % does not exist', new.scope_id
      using errcode = '23503';
  end if;

  if new.scope_type = 'group'
     and not exists (select 1 from public.groups where id = new.scope_id) then
    raise exception 'grant_scope_missing: group % does not exist', new.scope_id
      using errcode = '23503';
  end if;

  return new;
end;
$$;
revoke all on function private.validate_supervisor_grant_scope() from public;

create trigger supervisor_grants_scope_target_valid
  before insert or update on public.supervisor_grants
  for each row execute function private.validate_supervisor_grant_scope();

-- ---------------------------------------------------------------------------
-- DB-05: launch locale is not owner-approved (ADR-012 is an assumption).
-- Storing an implicit 'ar' default would silently encode that assumption in
-- every new profile, so the column keeps no default and allows NULL meaning
-- "no locale chosen yet".
-- ---------------------------------------------------------------------------
alter table public.profiles
  alter column preferred_locale drop not null,
  alter column preferred_locale drop default;

comment on column public.profiles.preferred_locale is
  'Provisional: NULL means no locale chosen. Do not default to ar until the launch locale/RTL decision is owner-approved (ADR-012).';

-- ---------------------------------------------------------------------------
-- DB-03: attendance is recorded by the trainer, reviewable while unapproved,
-- then frozen once approved. Approval actor and time are stored explicitly;
-- the row is never deletable, and record identity cannot be rewritten.
-- ---------------------------------------------------------------------------
alter table public.attendance_records
  add column approved_by uuid references auth.users(id) on delete restrict,
  add column approved_at timestamptz,
  add constraint attendance_records_approval_pair_check check (
    (approved_at is null and approved_by is null)
    or (approved_at is not null and approved_by is not null)
  ),
  add constraint attendance_records_approved_after_submission_check check (
    approved_at is null or approved_at >= submitted_at
  );

drop trigger if exists attendance_records_immutable on public.attendance_records;

create or replace function private.enforce_attendance_lifecycle()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'immutable_record: attendance rows cannot be deleted'
      using errcode = '55000';
  end if;

  if old.approved_at is not null then
    raise exception 'immutable_record: approved attendance rows cannot be edited'
      using errcode = '55000';
  end if;

  if new.lesson_id is distinct from old.lesson_id
     or new.group_id is distinct from old.group_id
     or new.membership_id is distinct from old.membership_id
     or new.student_id is distinct from old.student_id
     or new.submitted_by is distinct from old.submitted_by
     or new.submitted_at is distinct from old.submitted_at then
    raise exception 'immutable_record: attendance record identity cannot change'
      using errcode = '55000';
  end if;

  return new;
end;
$$;
revoke all on function private.enforce_attendance_lifecycle() from public;

create trigger attendance_records_lifecycle
  before update or delete on public.attendance_records
  for each row execute function private.enforce_attendance_lifecycle();

-- ---------------------------------------------------------------------------
-- DB-06: an assessment is submitted as an attempt, then approved once by the
-- trainer with an explicit actor and time. Approval is the only permitted
-- update; attempts are otherwise insert-only and re-assessment is a new row.
-- approved_at is no longer back-filled by a default, which previously recorded
-- every attempt as approved at insert time.
-- ---------------------------------------------------------------------------
alter table public.assessments
  alter column approved_at drop not null,
  alter column approved_at drop default,
  add column approved_by uuid references auth.users(id) on delete restrict,
  add constraint assessments_approval_pair_check check (
    (approved_at is null and approved_by is null)
    or (approved_at is not null and approved_by is not null)
  ),
  add constraint assessments_approved_after_creation_check check (
    approved_at is null or approved_at >= created_at
  );

drop trigger if exists assessments_immutable on public.assessments;

create or replace function private.enforce_assessment_lifecycle()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'immutable_record: assessment attempts cannot be deleted'
      using errcode = '55000';
  end if;

  if old.approved_at is not null then
    raise exception 'immutable_record: approved assessments cannot be edited'
      using errcode = '55000';
  end if;

  -- Approval is a one-way transition: every other column must stay identical.
  if (to_jsonb(new) - 'approved_at' - 'approved_by')
     is distinct from (to_jsonb(old) - 'approved_at' - 'approved_by') then
    raise exception 'immutable_record: only approval may change an unapproved assessment'
      using errcode = '55000';
  end if;

  if new.approved_at is null or new.approved_by is null then
    raise exception 'assessment_update_requires_approval: set approved_by and approved_at'
      using errcode = '55000';
  end if;

  return new;
end;
$$;
revoke all on function private.enforce_assessment_lifecycle() from public;

create trigger assessments_lifecycle
  before update or delete on public.assessments
  for each row execute function private.enforce_assessment_lifecycle();
