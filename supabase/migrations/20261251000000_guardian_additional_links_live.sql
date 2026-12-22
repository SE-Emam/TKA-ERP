-- ===========================================================================
-- Decision 10 turned ON, with the verification procedure Emam approved on
-- 2026-12-22 (04:40): guardian request -> admin approval -> audit at each step.
-- Prepare-only: delivered as a patch, NOT applied to the hosted project.
-- ===========================================================================
-- Wave 2 built the shape with the switch off. This file turns it on and makes
-- the flow real:
--
--   * `guardian_link_policy.additional_links_enabled` becomes true. The gate
--     stays in both functions, so a future owner decision can switch the flow
--     off again without deleting code;
--   * a guardian asks for an additional student link by the reference they
--     know (the student's name and/or code), not by an internal id they would
--     never have. The request stores that reference verbatim;
--   * an administrator resolves the reference to a real student and approves or
--     rejects. Approval creates the link through the same table an admin uses
--     today, so the existing audit trigger records `guardian.link_created`;
--   * every step is audited: `guardian.link_requested`,
--     `guardian.link_request_approved` / `guardian.link_request_rejected`, and
--     `guardian.link_created`.
--
-- The approval still decides what proof is enough: this file does not invent a
-- document check, it gives the administrator a queue and a decision.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. The switch, turned on
-- ---------------------------------------------------------------------------
update public.guardian_link_policy
   set additional_links_enabled = true,
       updated_at = now()
 where id;

comment on table public.guardian_link_policy is
  'One row. additional_links_enabled was turned ON on 2026-12-22 with the guardian-request / admin-approval procedure. The gate stays in both functions so it can be turned off again.';

-- ---------------------------------------------------------------------------
-- 2. A request carries the reference the guardian actually knows
-- ---------------------------------------------------------------------------
alter table public.guardian_link_requests alter column student_id drop not null;
alter table public.guardian_link_requests add column if not exists student_reference text;
update public.guardian_link_requests
   set student_reference = coalesce(student_reference, 'legacy request')
 where student_reference is null;
alter table public.guardian_link_requests alter column student_reference set not null;
alter table public.guardian_link_requests drop constraint if exists guardian_link_requests_reference_length;
alter table public.guardian_link_requests
  add constraint guardian_link_requests_reference_length
  check (char_length(btrim(student_reference)) between 3 and 120);

comment on column public.guardian_link_requests.student_reference is
  'What the guardian wrote to identify the student (name and/or code). The administrator resolves it at approval; the id is never typed by the guardian.';

-- ---------------------------------------------------------------------------
-- 3. request_additional_guardian_link(text)
-- ---------------------------------------------------------------------------
drop function if exists public.request_additional_guardian_link(uuid);

create or replace function public.request_additional_guardian_link(p_student_reference text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_reference text := btrim(coalesce(p_student_reference, ''));
  v_request_id uuid;
begin
  if v_actor is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if not public.is_guardian() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if not private.guardian_additional_links_enabled() then
    raise exception 'additional_link_policy_not_approved' using errcode = '22023';
  end if;

  if char_length(v_reference) < 3 or char_length(v_reference) > 120 then
    raise exception 'reference_length' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.guardian_link_requests r
     where r.guardian_id = v_actor and r.status = 'pending'
  ) then
    raise exception 'request_already_pending' using errcode = '23505';
  end if;

  insert into public.guardian_link_requests (guardian_id, student_reference)
    values (v_actor, v_reference)
    returning id into v_request_id;

  perform public.log_audit_event('guardian.link_requested', 'guardian_link_request', v_request_id, '{}'::jsonb);

  return v_request_id;
end;
$$;

comment on function public.request_additional_guardian_link(text) is
  'A guardian asks for an additional student link by the reference they know. Audited; the administrator decides what proof is enough.';

revoke all on function public.request_additional_guardian_link(text) from public;
revoke all on function public.request_additional_guardian_link(text) from anon;
grant execute on function public.request_additional_guardian_link(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. approve_guardian_link_request(request, student, decision, note)
-- ---------------------------------------------------------------------------
drop function if exists public.approve_guardian_link_request(uuid, text, text);

create or replace function public.approve_guardian_link_request(
  p_request_id uuid,
  p_student_id uuid,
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

  if p_decision = 'approved' then
    if p_student_id is null then
      raise exception 'student_required' using errcode = '22023';
    end if;

    if not exists (select 1 from auth.users u where u.id = p_student_id) then
      raise exception 'student_not_found' using errcode = 'P0002';
    end if;

    if p_student_id = v_request.guardian_id then
      raise exception 'invalid_student' using errcode = '22023';
    end if;

    update public.guardian_link_requests
       set status = 'approved',
           student_id = p_student_id,
           note = nullif(btrim(coalesce(p_note, '')), ''),
           decided_at = now(),
           decided_by = v_actor
     where id = p_request_id;

    insert into public.guardian_links (guardian_id, student_id, verified_by)
      values (v_request.guardian_id, p_student_id, v_actor)
      returning id into v_link_id;

    perform public.log_audit_event('guardian.link_request_approved', 'guardian_link_request', p_request_id, '{}'::jsonb);
    return v_link_id;
  end if;

  update public.guardian_link_requests
     set status = 'rejected',
         note = nullif(btrim(coalesce(p_note, '')), ''),
         decided_at = now(),
         decided_by = v_actor
   where id = p_request_id;

  perform public.log_audit_event('guardian.link_request_rejected', 'guardian_link_request', p_request_id, '{}'::jsonb);
  return null;
end;
$$;

comment on function public.approve_guardian_link_request(uuid, uuid, text, text) is
  'An administrator resolves the guardian reference to a student and approves or rejects. Approval creates the link (audited by the table trigger) and writes its own audit event.';

revoke all on function public.approve_guardian_link_request(uuid, uuid, text, text) from public;
revoke all on function public.approve_guardian_link_request(uuid, uuid, text, text) from anon;
grant execute on function public.approve_guardian_link_request(uuid, uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. The two read paths: the guardian's own requests, and the admin queue
-- ---------------------------------------------------------------------------
create or replace function public.guardian_link_requests_own()
returns table (
  request_id uuid,
  student_reference text,
  status text,
  requested_at timestamptz,
  decided_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if not public.is_guardian() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  return query
  select r.id, r.student_reference, r.status, r.requested_at, r.decided_at
    from public.guardian_link_requests r
   where r.guardian_id = v_actor
   order by r.requested_at desc;
end;
$$;

revoke all on function public.guardian_link_requests_own() from public;
revoke all on function public.guardian_link_requests_own() from anon;
grant execute on function public.guardian_link_requests_own() to authenticated;

create or replace function public.admin_guardian_link_requests(p_status text default 'pending')
returns table (
  request_id uuid,
  guardian_id uuid,
  guardian_name text,
  student_reference text,
  status text,
  requested_at timestamptz,
  decided_at timestamptz,
  note text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  return query
  select r.id, r.guardian_id, p.display_name, r.student_reference, r.status, r.requested_at, r.decided_at, r.note
    from public.guardian_link_requests r
    left join public.profiles p on p.id = r.guardian_id
   where p_status is null or p_status = 'all' or r.status = p_status
   order by r.requested_at asc;
end;
$$;

revoke all on function public.admin_guardian_link_requests(text) from public;
revoke all on function public.admin_guardian_link_requests(text) from anon;
grant execute on function public.admin_guardian_link_requests(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Resolving a student code, so the admin does not have to paste a uuid
-- ---------------------------------------------------------------------------
create or replace function public.admin_resolve_student_code(p_code text)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_hex text := lower(regexp_replace(btrim(coalesce(p_code, '')), '^TKA-STU-', '', 'i'));
  v_id uuid;
begin
  if v_actor is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if v_hex !~ '^[0-9a-f]{8}$' then
    return null;
  end if;

  select u.id into v_id
    from auth.users u
   where replace(u.id::text, '-', '') like v_hex || '%'
   limit 2;

  -- Ambiguous or missing: no answer rather than a guess.
  if v_id is null then
    return null;
  end if;

  if exists (
    select 1 from auth.users u
     where replace(u.id::text, '-', '') like v_hex || '%'
       and u.id <> v_id
  ) then
    return null;
  end if;

  return v_id;
end;
$$;

comment on function public.admin_resolve_student_code(text) is
  'Turns the TKA-STU-XXXXXXXX code shown in the desk into a student id, for the administrator only. Returns null when nothing matches or the prefix is ambiguous.';

revoke all on function public.admin_resolve_student_code(text) from public;
revoke all on function public.admin_resolve_student_code(text) from anon;
grant execute on function public.admin_resolve_student_code(text) to authenticated;

commit;
