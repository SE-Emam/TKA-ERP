-- ===========================================================================
-- STUDENTS SHEET: the events that put a student in the outbox
-- ===========================================================================
-- Approved registration plan rev 7 (2026-12-20), patch 4. The outbox table and
-- the private sheet are already in place (Rodaina built the sheet, 20261239000
-- created the table). This migration adds the three moments that produce a row,
-- as triggers, so no screen and no function has to remember to enqueue:
--
--   * an application is approved   -> 'approved:<admission id>'
--   * an application is withdrawn  -> 'withdrawn:<admission id>'
--   * the national ID and the photo are both in -> 'data_completed:<student id>'
--
-- The key of the sheet is the national ID, so a student approved but not yet
-- complete cannot have a row. The completion event is what turns that around,
-- and the sync holds an approved event until the ID exists rather than writing a
-- placeholder row.
--
-- The rows carry identifiers only: no name, no phone, no number. The payload is
-- built at send time by the function that holds the keys.
--
-- Idempotent: triggers are dropped and recreated; every insert is "on conflict
-- do nothing", so a repeated event cannot append a second row to the sheet.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Approval and withdrawal
-- ---------------------------------------------------------------------------
create or replace function public.students_sheet_enqueue_admission()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  if new.status = 'approved' then
    insert into public.students_sheet_outbox (event_key, event, student_id, admission_id)
    values ('approved:' || new.id::text, 'approved', new.applicant_user_id, new.id)
    on conflict (event_key) do nothing;
  elsif new.status = 'withdrawn' then
    insert into public.students_sheet_outbox (event_key, event, student_id, admission_id)
    values ('withdrawn:' || new.id::text, 'withdrawn', new.applicant_user_id, new.id)
    on conflict (event_key) do nothing;
  end if;

  return new;
end;
$$;

drop trigger if exists students_sheet_admission_event on public.admissions;
create trigger students_sheet_admission_event
  after update of status on public.admissions
  for each row execute function public.students_sheet_enqueue_admission();

-- ---------------------------------------------------------------------------
-- 2. The national ID and the photo are both in
-- ---------------------------------------------------------------------------
-- The same function serves both tables: whichever arrives second completes the
-- pair, and the "on conflict do nothing" keeps the first completion as the one
-- event. A later replacement of either value does not append another row.
create or replace function public.students_sheet_enqueue_completion()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student uuid := new.student_id;
  v_has_id boolean;
  v_has_photo boolean;
begin
  select exists (
    select 1 from public.student_private_data where student_id = v_student
  ) into v_has_id;

  select exists (
    select 1 from public.student_media where student_id = v_student and kind = 'photo'
  ) into v_has_photo;

  if v_has_id and v_has_photo then
    insert into public.students_sheet_outbox (event_key, event, student_id)
    values ('data_completed:' || v_student::text, 'data_completed', v_student)
    on conflict (event_key) do nothing;
  end if;

  return new;
end;
$$;

drop trigger if exists students_sheet_private_data_event on public.student_private_data;
create trigger students_sheet_private_data_event
  after insert or update on public.student_private_data
  for each row execute function public.students_sheet_enqueue_completion();

drop trigger if exists students_sheet_media_event on public.student_media;
create trigger students_sheet_media_event
  after insert or update on public.student_media
  for each row execute function public.students_sheet_enqueue_completion();

commit;
