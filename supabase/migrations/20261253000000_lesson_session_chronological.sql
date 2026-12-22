-- ===========================================================================
-- Decision 12, second half - a session number is chronological, not arrival order
--
-- What 20261250000000 delivered: the column, the unique index, an append-only
-- number on insert (max + 1) and a callable, dry-by-default backfill.
--
-- What that left open, and what Rodaina's acceptance criteria name: inserting a
-- session with an earlier date, or editing a session's date, still left the
-- group's numbers in arrival order. "Every session numbered chronologically"
-- was only true after someone ran the backfill by hand.
--
-- This file makes it true on every write:
--   * after an insert, or an update that moves a session's date, its group or
--     its cancelled state, the group is renumbered chronologically by
--     (starts_at, id) - but only when it is actually out of order;
--   * a cancelled session keeps its number through that renumbering, and keeps
--     showing as cancelled: its number is reserved and the live sessions take
--     the remaining positions in order. That is why the renumbering skips
--     numbers rather than counting 1..n blindly;
--   * a session with no date still has no number.
--
-- The rewrite is real: editing a date rewrites the numbers of the sessions
-- after it in that group. `backfill_lesson_session_numbers` is unchanged and
-- still the way to repair a whole project in one call.
--
-- This trigger runs as the table owner and is not client-callable. It is the
-- same rule for every writer, including the office editing a lesson in the
-- dashboard, so there is no path that leaves a group unordered.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. One group, chronological, cancelled numbers reserved
-- ---------------------------------------------------------------------------
create or replace function private.renumber_group_session_numbers(p_group_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_changed integer := 0;
begin
  if p_group_id is null then
    return 0;
  end if;

  with reserved as (
    select l.session_number as n
      from public.lessons l
     where l.group_id = p_group_id
       and l.session_number is not null
       and l.status = 'cancelled'
  ),
  ordered as (
    select l.id,
           l.session_number as current_number,
           row_number() over (order by l.starts_at, l.id) as position
      from public.lessons l
     where l.group_id = p_group_id
       and l.starts_at is not null
       and l.status <> 'cancelled'
  ),
  slots as (
    select g.i as slot, row_number() over (order by g.i) as position
      from generate_series(
             1,
             (select count(*) from ordered) + (select count(*) from reserved)
           ) as g(i)
     where g.i not in (select n from reserved)
  ),
  target as (
    select o.id, o.current_number, s.slot
      from ordered o
      join slots s on s.position = o.position
  )
  select count(*)::integer into v_changed
    from target
   where current_number is distinct from slot;

  if v_changed = 0 then
    return 0;
  end if;

  -- Guard: the updates below must not re-enter this rule.
  perform set_config('tka.renumbering', 'on', true);

  -- Two passes so the unique index never sees a duplicate mid-update.
  update public.lessons l
     set session_number = null
   where l.group_id = p_group_id
     and l.starts_at is not null
     and l.status <> 'cancelled';

  with reserved as (
    select l.session_number as n
      from public.lessons l
     where l.group_id = p_group_id
       and l.session_number is not null
       and l.status = 'cancelled'
  ),
  ordered as (
    select l.id,
           row_number() over (order by l.starts_at, l.id) as position
      from public.lessons l
     where l.group_id = p_group_id
       and l.starts_at is not null
       and l.status <> 'cancelled'
  ),
  slots as (
    select g.i as slot, row_number() over (order by g.i) as position
      from generate_series(
             1,
             (select count(*) from ordered) + (select count(*) from reserved)
           ) as g(i)
     where g.i not in (select n from reserved)
  ),
  target as (
    select o.id, s.slot
      from ordered o
      join slots s on s.position = o.position
  )
  update public.lessons l
     set session_number = t.slot
    from target t
   where l.id = t.id;

  perform set_config('tka.renumbering', 'off', true);

  return v_changed;
end;
$$;

revoke all on function private.renumber_group_session_numbers(uuid) from public;

comment on function private.renumber_group_session_numbers(uuid) is
  'Renumbers one group''s dated sessions by (starts_at, id), reserving the numbers held by cancelled sessions. Returns how many numbers moved. Internal: called by the trigger and by the backfill path.';

-- ---------------------------------------------------------------------------
-- 2. The trigger: every write that can break the order repairs it
-- ---------------------------------------------------------------------------
create or replace function private.lessons_keep_chronological()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(current_setting('tka.renumbering', true), 'off') = 'on' then
    return null;
  end if;

  perform private.renumber_group_session_numbers(new.group_id);

  if tg_op = 'UPDATE' and old.group_id is distinct from new.group_id then
    perform private.renumber_group_session_numbers(old.group_id);
  end if;

  return null;
end;
$$;

revoke all on function private.lessons_keep_chronological() from public;

drop trigger if exists lessons_keep_chronological on public.lessons;
create trigger lessons_keep_chronological
  after insert or update of starts_at, group_id, status on public.lessons
  for each row execute function private.lessons_keep_chronological();

comment on trigger lessons_keep_chronological on public.lessons is
  'Decision 12 (2026-12-22): a back-dated insert or a date edit renumbers the group chronologically. Cancelled sessions keep their number and their cancelled status.';

-- ---------------------------------------------------------------------------
-- 3. The append trigger from 20261250000000 keeps its job
--    A new session still takes max + 1 first; the trigger above then moves it
--    to its chronological position when the date is earlier than a session
--    already in the group. Nothing to change in that function, and this note
--    exists so nobody reads the two as competing rules.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 4. Repair any group already out of order, once, at migration time
-- ---------------------------------------------------------------------------
do $$
declare
  v_group uuid;
  v_total integer := 0;
begin
  perform set_config('tka.renumbering', 'on', true);
  for v_group in
    select distinct l.group_id from public.lessons l where l.starts_at is not null
  loop
    v_total := v_total + private.renumber_group_session_numbers(v_group);
  end loop;
  perform set_config('tka.renumbering', 'off', true);
  raise notice 'lesson session numbers moved: %', v_total;
end;
$$;

commit;
