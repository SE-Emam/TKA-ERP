-- ===========================================================================
-- Guardian decisions 9, 10 and 11, approved 2026-12-22 (02:58)
-- Prepare-only: delivered as a patch, NOT applied to the hosted project.
-- ===========================================================================
-- Decision 9 - the guardian sees the linked student's name
--   `profiles` had one read policy (own row) plus admin, so the guardian desk
--   fell back to TKA-STU-XXXXXXXX. The policy below opens exactly one row per
--   ACTIVE link: the linked student's own profile, and nothing else. A revoked
--   link reads no name, and a student the guardian is not linked to is not
--   reachable. No column of another student, no list of students.
--
-- Decision 10 - more than one linked student
--   The unique index `one_active_guardian_link` allowed one active link per
--   guardian, so a parent of two students could not be linked to both. It is
--   replaced by `one_active_link_per_guardian_student` on (guardian_id,
--   student_id) where revoked_at is null: still one live link per pair, and any
--   number of pairs.
--
--   The verification procedure for an ADDITIONAL link is not decided. So the
--   request-and-approve shape exists behind a switch that is OFF, and no
--   function in this file can turn it on:
--     * `guardian_link_policy.additional_links_enabled` defaults to false and
--       has no setter in code; flipping it is a deliberate owner act;
--     * `request_additional_guardian_link` and
--       `approve_guardian_link_request` both refuse with
--       `additional_link_policy_not_approved` while the switch is off;
--     * the request table is closed to direct reads and writes.
--   Nothing here decides what proof of relationship an extra link needs.
--
--   Every link write is audited by a trigger on `guardian_links`, because an
--   administrator creates links by writing the table directly (the admin policy
--   in 20261106000000), so there is no callable function to log from. This
--   departs from the function-level logging convention of 20261224000000 only
--   where that convention has no call site; it does not double-log anything.
--
-- Decision 11 - the whole attendance history
--   `guardian_attendance` already returns every recorded session of the linked
--   student, across groups and levels, with no window. This file changes
--   nothing there; the test proves the history is not cut.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Decision 9: a guardian reads the linked student's profile row
-- ---------------------------------------------------------------------------
drop policy if exists profiles_guardian_linked_read on public.profiles;
create policy profiles_guardian_linked_read on public.profiles
  for select to authenticated
  using (
    public.is_guardian()
    and exists (
      select 1
        from public.guardian_links gl
       where gl.guardian_id = auth.uid()
         and gl.student_id = profiles.id
         and gl.revoked_at is null
    )
  );

comment on policy profiles_guardian_linked_read on public.profiles is
  'Decision 9 (2026-12-22): a guardian reads the display name of an actively linked student, and no other profile row.';

-- ---------------------------------------------------------------------------
-- 2. Decision 10: one live link per (guardian, student), not one per guardian
-- ---------------------------------------------------------------------------
drop index if exists public.one_active_guardian_link;
create unique index one_active_link_per_guardian_student
  on public.guardian_links(guardian_id, student_id)
  where revoked_at is null;

-- ---------------------------------------------------------------------------
-- 3. Decision 10: audit every link write, including the admin's direct insert
-- ---------------------------------------------------------------------------
create or replace function private.audit_guardian_link_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.audit_events (actor_id, action_key, subject_type, subject_id, metadata)
    values (auth.uid(), 'guardian.link_created', 'guardian_link', new.id, '{}'::jsonb);
    return new;
  end if;

  if tg_op = 'UPDATE' and old.revoked_at is null and new.revoked_at is not null then
    insert into public.audit_events (actor_id, action_key, subject_type, subject_id, metadata)
    values (auth.uid(), 'guardian.link_revoked', 'guardian_link', new.id, '{}'::jsonb);
  end if;

  return new;
end;
$$;

revoke all on function private.audit_guardian_link_change() from public;

drop trigger if exists guardian_links_audit on public.guardian_links;
create trigger guardian_links_audit
  after insert or update of revoked_at on public.guardian_links
  for each row execute function private.audit_guardian_link_change();

-- ---------------------------------------------------------------------------
-- 4. Decision 10: the request-and-approve shape, with the switch off
-- ---------------------------------------------------------------------------
create table public.guardian_link_policy (
  id boolean primary key default true check (id),
  additional_links_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

insert into public.guardian_link_policy (id, additional_links_enabled) values (true, false)
  on conflict (id) do nothing;

comment on table public.guardian_link_policy is
  'One row. additional_links_enabled is OFF until the owner approves a verification procedure for an additional guardian link (decision 10, 2026-12-22). No function in the repository sets it.';

alter table public.guardian_link_policy enable row level security;
alter table public.guardian_link_policy force row level security;
revoke all on public.guardian_link_policy from anon, authenticated;

create table public.guardian_link_requests (
  id uuid primary key default gen_random_uuid(),
  guardian_id uuid not null references auth.users(id) on delete restrict,
  student_id uuid not null references auth.users(id) on delete restrict,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  note text,
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users(id) on delete restrict,
  check (guardian_id <> student_id),
  check ((decided_at is null and decided_by is null) or (decided_at is not null and decided_by is not null))
);

create unique index one_pending_guardian_link_request
  on public.guardian_link_requests(guardian_id, student_id)
  where status = 'pending';

comment on table public.guardian_link_requests is
  'The shape of an additional-link request. Unreachable while guardian_link_policy.additional_links_enabled is false.';

alter table public.guardian_link_requests enable row level security;
alter table public.guardian_link_requests force row level security;
revoke all on public.guardian_link_requests from anon, authenticated;

create or replace function private.guardian_additional_links_enabled()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select additional_links_enabled from public.guardian_link_policy where id), false);
$$;

revoke all on function private.guardian_additional_links_enabled() from public;

create or replace function public.request_additional_guardian_link(p_student_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_request_id uuid;
begin
  if v_actor is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if not public.is_guardian() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if not private.guardian_additional_links_enabled() then
    -- The shape exists; the policy does not. Nothing is created.
    raise exception 'additional_link_policy_not_approved' using errcode = '22023';
  end if;

  if p_student_id is null then
    raise exception 'student_required' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.guardian_links gl
     where gl.guardian_id = v_actor and gl.student_id = p_student_id and gl.revoked_at is null
  ) then
    raise exception 'already_linked' using errcode = '23505';
  end if;

  insert into public.guardian_link_requests (guardian_id, student_id)
    values (v_actor, p_student_id)
    returning id into v_request_id;

  return v_request_id;
end;
$$;

comment on function public.request_additional_guardian_link(uuid) is
  'Asks for an additional guardian link. Refuses while the additional-link policy switch is off (decision 10, 2026-12-22).';

revoke all on function public.request_additional_guardian_link(uuid) from public;
revoke all on function public.request_additional_guardian_link(uuid) from anon;
grant execute on function public.request_additional_guardian_link(uuid) to authenticated;

create or replace function public.approve_guardian_link_request(
  p_request_id uuid,
  p_decision text,
  p_note text default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_request record;
  v_link_id uuid;
begin
  if v_actor is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if not private.guardian_additional_links_enabled() then
    raise exception 'additional_link_policy_not_approved' using errcode = '22023';
  end if;

  if p_decision is null or p_decision not in ('approved', 'rejected') then
    raise exception 'invalid_decision' using errcode = '22023';
  end if;

  select * into v_request
    from public.guardian_link_requests
   where id = p_request_id
     and status = 'pending';

  if v_request.id is null then
    raise exception 'request_not_pending' using errcode = '22023';
  end if;

  update public.guardian_link_requests
     set status = p_decision,
         note = nullif(btrim(coalesce(p_note, '')), ''),
         decided_at = now(),
         decided_by = v_actor
   where id = p_request_id;

  if p_decision = 'approved' then
    insert into public.guardian_links (guardian_id, student_id, verified_by)
      values (v_request.guardian_id, v_request.student_id, v_actor)
      returning id into v_link_id;
    perform public.log_audit_event('guardian.link_request_approved', 'guardian_link_request', p_request_id, '{}'::jsonb);
    return v_link_id;
  end if;

  perform public.log_audit_event('guardian.link_request_rejected', 'guardian_link_request', p_request_id, '{}'::jsonb);
  return null;
end;
$$;

comment on function public.approve_guardian_link_request(uuid, text, text) is
  'Approves or rejects an additional-link request. Refuses while the additional-link policy switch is off (decision 10, 2026-12-22).';

revoke all on function public.approve_guardian_link_request(uuid, text, text) from public;
revoke all on function public.approve_guardian_link_request(uuid, text, text) from anon;
grant execute on function public.approve_guardian_link_request(uuid, text, text) to authenticated;

commit;
