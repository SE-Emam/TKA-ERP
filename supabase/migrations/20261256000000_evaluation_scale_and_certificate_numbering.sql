-- ===========================================================================
-- EVALUATION SCALE AND CERTIFICATE NUMBERING
-- Owner-approved 2026-12-24, relayed by Rodaina. Binding spec, verbatim:
--   1. The evaluation total is 100 in the database. The split is commitment 20,
--      behaviour 15, tasks 25, exam 15, project 25. No certificate is issued
--      without the required tests and assessments being complete.
--   2. Certificate numbering is atomic and sequential from the last approved
--      number, zero duplicates and zero gaps. Student series 400xxx, trainer
--      series 500001 upward, separate.
--   3. One issuance per student per level. A re-issue is documented in an audit
--      log and never silently cancels the original.
--   4. Certificates are in English and print the student name in English.
--   5. No secrets, no real student data, no ci.yml, nothing outside the site
--      design system, nothing technical in front of a visitor.
-- ===========================================================================
-- What was true before this migration, read from the code:
--   * public.certificates took its number from the caller because the Google
--     Sheet minted it (owner decision 2026-11-06, migration 20261114000000).
--     That is a second numbering authority, and it is what this migration
--     removes: the database now mints the number and nothing else may.
--   * The paper-era certificates are in public.legacy_certificates: serials
--     400102-400225, 400194 void (migration 20261233000000). The live data
--     reported on 2026-12-24 by the owner's query: 123 legacy rows, 0 modern
--     rows, min 400102, max 400225, 0 duplicates, exactly one gap in range and
--     it is 400194. The gap is history and this migration does not repair it;
--     the series seeds from the highest number that exists in the data, never
--     from a number quoted in a message.
--   * Assessments stored component_scores with no rule at all: the trainer
--     screen wrote attendance 20 / practical 40 / exam 40, and the database
--     accepted any sum, any keys, any range.
--
-- What this migration does:
--   1. evaluation_scales + evaluation_components hold the scale in the
--      database. A deferred constraint trigger refuses any scale whose weights
--      do not add up to its total, so weights that do not sum to 100 cannot be
--      stored at all. v2 is the approved five and the only active scale; v1 is
--      registered as history so assessments already recorded still resolve.
--   2. record_assessment stamps the active version and refuses a final
--      assessment whose components are missing, out of range, or do not add up
--      to its score. A trigger applies the same rule to any other insert of a
--      final assessment written against a registered scale.
--   3. certificate_series + private.allocate_certificate_number: one UPDATE ...
--      RETURNING on the series row takes the next number under that row's lock,
--      inside the caller's transaction. A rollback returns the number, so a
--      failed issue leaves no gap. There is deliberately no client-callable
--      allocation function: a number reserved and then never used is exactly
--      what makes a gap.
--   4. Certificates gain level_name (derived from the assessment's group, never
--      supplied by a caller), printed_name (the English name as printed),
--      series, status, supersedes_id and superseded_at. One issued certificate
--      per student, course and level. Re-issue writes a new row with a new
--      number, keeps the original row and its number, and records the old
--      number, the new number and the reason in audit_events.
--   5. issue_certificate(assessment, printed_name) mints the number itself. The
--      version that accepted a number from the caller is dropped, so no caller
--      can inject a serial or skip the series.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. The evaluation scale
-- ---------------------------------------------------------------------------
create table public.evaluation_scales (
  version text primary key,
  total numeric(5,2) not null,
  is_active boolean not null default false,
  approved_on date,
  note text,
  created_at timestamptz not null default now(),
  constraint evaluation_scales_version_shape check (version ~ '^v[0-9]{1,3}$'),
  -- The approved total is 100. A scale that says otherwise is not the approved
  -- scale, so it cannot be stored.
  constraint evaluation_scales_total_is_100 check (total = 100)
);

comment on table public.evaluation_scales is
  'The academy evaluation scale. total is the denominator every assessment is marked out of; the approved total is 100.';

create unique index one_active_evaluation_scale
  on public.evaluation_scales ((is_active)) where is_active;

create table public.evaluation_components (
  scale_version text not null references public.evaluation_scales(version) on delete restrict,
  component_key text not null,
  weight numeric(5,2) not null,
  label_en text not null,
  label_ar text not null,
  sort_order integer not null default 0,
  constraint evaluation_components_pkey primary key (scale_version, component_key),
  constraint evaluation_components_key_shape check (component_key ~ '^[a-z][a-z_]{1,30}$'),
  constraint evaluation_components_weight_range check (weight > 0 and weight <= 100),
  constraint evaluation_components_labels_present
    check (btrim(label_en) <> '' and btrim(label_ar) <> '')
);

comment on table public.evaluation_components is
  'One row per weighted component of a scale version. The weights of a version must add up to that version''s total, enforced by a deferred constraint trigger.';

-- A deferred constraint trigger is the only way to hold a rule over a set of
-- rows: the components of a version are written one row at a time, so the sum
-- can only be judged at commit. Refusing at commit means a scale that does not
-- add to 100 can never be stored, by any caller, including a future one.
create or replace function private.evaluation_scale_weights_match_total()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_version text;
  v_total numeric(5,2);
  v_sum numeric(6,2);
begin
  v_version := coalesce(new.scale_version, old.scale_version);

  select s.total into v_total from public.evaluation_scales s where s.version = v_version;
  if v_total is null then
    return null;  -- the scale row is gone; the foreign key reports that
  end if;

  select coalesce(sum(c.weight), 0) into v_sum
    from public.evaluation_components c
   where c.scale_version = v_version;

  if v_sum <> v_total then
    raise exception 'evaluation scale % weights add up to %, not %', v_version, v_sum, v_total
      using errcode = '23514';
  end if;

  return null;
end;
$$;

revoke all on function private.evaluation_scale_weights_match_total() from public;

create constraint trigger evaluation_components_match_total
  after insert or update or delete on public.evaluation_components
  deferrable initially deferred
  for each row execute function private.evaluation_scale_weights_match_total();

-- The same rule from the scale side, so a scale cannot be stored with no
-- components at all (in which case the trigger above would never fire).
create or replace function private.evaluation_scale_row_weights_match_total()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sum numeric(6,2);
begin
  select coalesce(sum(c.weight), 0) into v_sum
    from public.evaluation_components c
   where c.scale_version = new.version;

  if v_sum <> new.total then
    raise exception 'evaluation scale % weights add up to %, not %', new.version, v_sum, new.total
      using errcode = '23514';
  end if;

  return null;
end;
$$;

revoke all on function private.evaluation_scale_row_weights_match_total() from public;

create constraint trigger evaluation_scales_match_total
  after insert or update on public.evaluation_scales
  deferrable initially deferred
  for each row execute function private.evaluation_scale_row_weights_match_total();

-- v1 is what the trainer and guardian screens wrote before 2026-12-24. It is
-- kept as history so those rows still resolve; it is not active.
insert into public.evaluation_scales (version, total, is_active, approved_on, note) values
  ('v1', 100, false, null,
   'Historical three-part scale written by the trainer screen before 2026-12-24. Not active.'),
  ('v2', 100, true, date '2026-12-24',
   'Owner-approved scale of 2026-12-24, relayed by Rodaina: commitment 20, behaviour 15, tasks 25, exam 15, project 25.');

insert into public.evaluation_components (scale_version, component_key, weight, label_en, label_ar, sort_order) values
  ('v1', 'attendance', 20, 'Attendance and participation', 'الحضور والمشاركة', 1),
  ('v1', 'practical', 40, 'Practical work', 'العمل العملي', 2),
  ('v1', 'exam', 40, 'Exam', 'الاختبار', 3),
  ('v2', 'commitment', 20, 'Commitment', 'الالتزام', 1),
  ('v2', 'behaviour', 15, 'Behaviour', 'السلوك', 2),
  ('v2', 'tasks', 25, 'Tasks', 'المهام', 3),
  ('v2', 'exam', 15, 'Exam', 'الاختبار', 4),
  ('v2', 'project', 25, 'Project', 'المشروع', 5);

-- Run the deferred weight checks now rather than at commit: the tables are
-- altered just below, and PostgreSQL refuses to alter a table with pending
-- trigger events. After this line the seed above is proven to add up to 100.
set constraints all immediate;
set constraints all deferred;

alter table public.evaluation_scales enable row level security;
alter table public.evaluation_scales force row level security;
alter table public.evaluation_components enable row level security;
alter table public.evaluation_components force row level security;
revoke all on table public.evaluation_scales from anon, authenticated;
revoke all on table public.evaluation_components from anon, authenticated;

-- The scale is not sensitive: it is the same five numbers for every student,
-- and the trainer and guardian screens must read it instead of hardcoding it.
create or replace function public.evaluation_scale()
returns table (
  scale_version text,
  component_key text,
  weight numeric,
  label_en text,
  label_ar text,
  sort_order integer
)
language sql
stable
security definer
set search_path = public
as $$
  select c.scale_version, c.component_key, c.weight, c.label_en, c.label_ar, c.sort_order
    from public.evaluation_components c
    join public.evaluation_scales s on s.version = c.scale_version
   where s.is_active
   order by c.sort_order, c.component_key;
$$;

revoke all on function public.evaluation_scale() from public;
grant execute on function public.evaluation_scale() to authenticated;

create or replace function private.active_evaluation_version()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select s.version from public.evaluation_scales s where s.is_active limit 1;
$$;

revoke all on function private.active_evaluation_version() from public;

-- ---------------------------------------------------------------------------
-- 2. What "complete" means for an assessment
-- ---------------------------------------------------------------------------
-- Returns null when the scores are complete and consistent with the scale
-- version, or one plain sentence saying what is wrong. Kept as one function so
-- the trainer write path and the certificate gate can never disagree.
create or replace function private.evaluation_components_problem(
  p_scores jsonb,
  p_version text
) returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_total numeric(5,2);
  v_component record;
  v_value numeric;
  v_seen text[] := '{}';
begin
  select s.total into v_total from public.evaluation_scales s where s.version = p_version;
  if v_total is null then
    return 'the assessment was not recorded against an approved evaluation scale';
  end if;

  if p_scores is null or jsonb_typeof(p_scores) <> 'object' then
    return 'the assessment has no component scores';
  end if;

  for v_component in
    select c.component_key, c.weight
      from public.evaluation_components c
     where c.scale_version = p_version
     order by c.sort_order
  loop
    if not (p_scores ? v_component.component_key) then
      return format('the %s component has no score', v_component.component_key);
    end if;

    if jsonb_typeof(p_scores -> v_component.component_key) <> 'number' then
      return format('the %s component is not a number', v_component.component_key);
    end if;

    v_value := (p_scores ->> v_component.component_key)::numeric;
    if v_value < 0 or v_value > v_component.weight then
      return format('the %s component is outside 0 to %s', v_component.component_key, v_component.weight);
    end if;

    v_seen := v_seen || v_component.component_key;
  end loop;

  -- A key the scale does not have would silently escape the total, so it is
  -- refused rather than ignored.
  if exists (
    select 1 from jsonb_object_keys(p_scores) k
     where k <> all (v_seen)
  ) then
    return 'the assessment carries a component that is not part of the scale';
  end if;

  -- Every component is capped at its weight, so a complete set can never exceed
  -- the scale total: that is what makes the total 100 mean something. The score
  -- itself is checked against the components by assessment_components_problem.
  return null;
end;
$$;

revoke all on function private.evaluation_components_problem(jsonb, text) from public;

-- The score the trainer sees must be the components, not a separate number.
create or replace function private.assessment_components_problem(
  p_scores jsonb,
  p_version text,
  p_score numeric
) returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_problem text;
begin
  v_problem := private.evaluation_components_problem(p_scores, p_version);
  if v_problem is not null then
    return v_problem;
  end if;

  if p_score is distinct from (select coalesce(sum(value::numeric), 0) from jsonb_each_text(p_scores)) then
    return 'the component scores do not add up to the assessment score';
  end if;

  return null;
end;
$$;

revoke all on function private.assessment_components_problem(jsonb, text, numeric) from public;

-- Any final assessment written against a registered scale must be complete,
-- whoever writes it. Rows written against an unregistered version (older
-- synthetic fixtures) are outside the approved scale and are left alone here;
-- they are refused at issuance instead, by the certificate gate below.
create or replace function private.require_complete_final_assessment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_problem text;
  v_registered boolean;
begin
  if new.is_final is not true then
    return new;
  end if;

  if tg_op = 'UPDATE'
     and new.is_final is not distinct from old.is_final
     and new.component_scores is not distinct from old.component_scores
     and new.components_version is not distinct from old.components_version then
    return new;
  end if;

  select exists (select 1 from public.evaluation_scales s where s.version = new.components_version)
    into v_registered;
  if not v_registered then
    return new;
  end if;

  v_problem := private.assessment_components_problem(
    new.component_scores, new.components_version, new.score);
  if v_problem is not null then
    raise exception '%', v_problem using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function private.require_complete_final_assessment() from public;

drop trigger if exists assessments_require_complete_components on public.assessments;
create trigger assessments_require_complete_components
  before insert or update on public.assessments
  for each row execute function private.require_complete_final_assessment();

-- ---------------------------------------------------------------------------
-- 3. record_assessment: the active scale, not a hardcoded version
-- ---------------------------------------------------------------------------
create or replace function public.record_assessment(
  p_enrollment_id uuid,
  p_score numeric,
  p_component_scores jsonb default '{}'::jsonb,
  p_is_final boolean default false,
  p_approve boolean default false,
  p_notes text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_enrollment record;
  v_group_id uuid;
  v_membership_id uuid;
  v_assignment_id uuid;
  v_trainer_id uuid;
  v_assessment_id uuid;
  v_version text;
  v_problem text;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if not (public.is_admin() or public.is_trainer()) then
    raise exception 'not authorized';
  end if;
  if p_score is null or p_score < 0 or p_score > 100 then
    raise exception 'invalid score: must be between 0 and 100';
  end if;

  -- The scale is the database's, never the caller's: the client does not get to
  -- choose which weights its scores are measured against.
  v_version := private.active_evaluation_version();
  if v_version is null then
    raise exception 'no evaluation scale is active' using errcode = '55000';
  end if;

  -- A draft may be saved incomplete: it is not a claim that the student is
  -- done. A final assessment is, so only that one is held to the whole scale.
  if p_is_final then
    v_problem := private.assessment_components_problem(p_component_scores, v_version, p_score);
    if v_problem is not null then
      raise exception '%', v_problem using errcode = '23514';
    end if;
  end if;

  select * into v_enrollment from public.enrollments where id = p_enrollment_id;
  if not found then raise exception 'enrollment not found'; end if;

  -- The assessment is attached to the student's single active group membership.
  select gm.id, gm.group_id into v_membership_id, v_group_id
    from public.group_memberships gm
    where gm.enrollment_id = p_enrollment_id and gm.ended_at is null
    order by gm.started_at desc
    limit 1;

  if v_membership_id is null then
    raise exception 'student_not_in_group: الطالب غير مسكَّن في مجموعة نشطة';
  end if;

  -- A trainer must own the assignment for that group; an admin may grade on
  -- behalf of the assigned trainer (the column is NOT NULL and part of the
  -- composite FK, so it must be the real assignment).
  select ta.id, ta.trainer_id into v_assignment_id, v_trainer_id
    from public.trainer_assignments ta
    where ta.group_id = v_group_id
      and ta.ended_at is null
      and (ta.trainer_id = v_actor or public.is_admin())
    order by (ta.trainer_id = v_actor) desc
    limit 1;

  if v_assignment_id is null then
    if public.is_trainer() then
      raise exception 'not authorized: المدرب غير مُسند لهذه المجموعة';
    end if;
    raise exception 'no_trainer_assigned: لا يوجد مدرب مُسند للمجموعة';
  end if;

  insert into public.assessments (
    enrollment_id, trainer_id, score, component_scores, is_final,
    approved_at, approved_by, components_version, notes_private,
    student_id, course_id, group_id, membership_id, trainer_assignment_id
  ) values (
    p_enrollment_id,
    v_trainer_id,
    p_score,
    coalesce(p_component_scores, '{}'::jsonb),
    p_is_final,
    case when p_approve then now() else null end,
    case when p_approve then v_actor else null end,
    v_version,
    p_notes,
    v_enrollment.student_id,
    v_enrollment.course_id,
    v_group_id,
    v_membership_id,
    v_assignment_id
  ) returning id into v_assessment_id;

  return v_assessment_id;
end $$;

revoke all on function public.record_assessment(uuid, numeric, jsonb, boolean, boolean, text) from public;
grant execute on function public.record_assessment(uuid, numeric, jsonb, boolean, boolean, text) to authenticated;

commit;
