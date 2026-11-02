-- RPCs (SECURITY DEFINER) for sensitive multi-row operations.
-- All re-check authorization inside the transaction. Default-deny EXECUTE.

-- 1. approve_admission
create or replace function public.approve_admission(
  p_admission_id uuid,
  p_decision text,
  p_reason_code text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if p_decision not in ('approved','rejected') then raise exception 'invalid decision'; end if;
  if not (public.is_admin() or public.has_grant(v_actor, 'admissions.review', 'admissions', null)) then
    raise exception 'not authorized';
  end if;
  update public.admissions
    set status = p_decision::public.admission_status,
        reviewed_by = v_actor,
        reviewed_at = now(),
        rejection_reason_code = case when p_decision='rejected' then p_reason_code else null end
    where id = p_admission_id
      and status = 'pending';
  if not found then raise exception 'admission not pending or not found'; end if;
end $$;

revoke all on function public.approve_admission(uuid,text,text) from public;
grant execute on function public.approve_admission(uuid,text,text) to authenticated;

-- 2. approve_attendance (freeze)
create or replace function public.approve_attendance(p_attendance_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_group uuid;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  select group_id into v_group from public.attendance_records where id = p_attendance_id;
  if v_group is null then raise exception 'attendance not found'; end if;
  if not (public.is_admin() or (public.is_trainer() and exists (
       select 1 from public.trainer_assignments ta where ta.trainer_id = v_actor and ta.group_id = v_group))) then
    raise exception 'not authorized';
  end if;
  update public.attendance_records
    set approved_at = now(), approved_by = v_actor
    where id = p_attendance_id and approved_at is null;
  if not found then raise exception 'already approved or not found'; end if;
end $$;

revoke all on function public.approve_attendance(uuid) from public;
grant execute on function public.approve_attendance(uuid) to authenticated;

-- 3. record_payment (atomic, idempotent)
create or replace function public.record_payment(
  p_due_id uuid,
  p_amount_minor bigint,
  p_currency text,
  p_method text,
  p_idempotency_key text,
  p_collected_by uuid default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_due record;
  v_payment_id uuid;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  if not public.is_admin() then raise exception 'not authorized'; end if;
  if p_method not in ('cash','bank_transfer','card','other') then raise exception 'invalid method'; end if;

  -- idempotency: return existing payment if key matches
  select id into v_payment_id from public.payments where idempotency_key = p_idempotency_key;
  if v_payment_id is not null then return v_payment_id; end if;

  select d.*, s.currency as sub_currency, s.amount_minor as sub_amount
    into v_due
    from public.dues d
    join public.subscriptions s on s.id = d.subscription_id
    where d.id = p_due_id
    for update;
  if not found then raise exception 'due not found'; end if;
  if v_due.status = 'paid' then raise exception 'due already paid'; end if;
  if p_amount_minor <> v_due.amount_minor then raise exception 'amount mismatch'; end if;
  if length(p_currency) <> 3 then raise exception 'invalid currency code'; end if;
  if p_currency <> v_due.sub_currency then raise exception 'currency mismatch'; end if;

  insert into public.payments (due_id, amount_minor, currency, method, paid_at, collected_by, idempotency_key)
    values (p_due_id, p_amount_minor, p_currency, p_method, now(), coalesce(p_collected_by, v_actor), p_idempotency_key)
    returning id into v_payment_id;

  update public.dues set status = 'paid' where id = p_due_id;

  return v_payment_id;
end $$;

revoke all on function public.record_payment(uuid,bigint,text,text,text,uuid) from public;
grant execute on function public.record_payment(uuid,bigint,text,text,text,uuid) to authenticated;
