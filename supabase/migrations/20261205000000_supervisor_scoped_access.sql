-- Supervisor scoped access: read paths that match the approved grant matrix,
-- plus finance RPC alignment on the approved `finance.manage` key.
--
-- The administrator is the only actor allowed to create/revoke grants. These
-- policies only let a supervisor READ what an active grant already covers.
-- Writes remain routed through SECURITY DEFINER RPCs with their own checks.

-- ---------------------------------------------------------------------------
-- 1. Groups: read within groups.view / groups.manage scope
-- ---------------------------------------------------------------------------
drop policy if exists groups_supervisor_read on public.groups;
create policy groups_supervisor_read on public.groups
  for select to authenticated
  using (
    public.has_grant(auth.uid(), 'groups.view', 'group', groups.id)
    or public.has_grant(auth.uid(), 'groups.view', 'course', groups.course_id)
    or public.has_grant(auth.uid(), 'groups.view', 'all', null)
    or public.has_grant(auth.uid(), 'groups.manage', 'group', groups.id)
    or public.has_grant(auth.uid(), 'groups.manage', 'course', groups.course_id)
    or public.has_grant(auth.uid(), 'groups.manage', 'all', null)
  );

-- ---------------------------------------------------------------------------
-- 1b. Admissions: supervisor read requires the approved admissions.review
--     grant. Supervisor status alone no longer opens the whole queue.
-- ---------------------------------------------------------------------------
drop policy if exists admissions_supervisor_read on public.admissions;
create policy admissions_supervisor_read on public.admissions
  for select to authenticated
  using (public.has_grant(auth.uid(), 'admissions.review', 'admissions', null));

drop policy if exists admissions_own on public.admissions;
create policy admissions_own on public.admissions
  for select to authenticated
  using (
    applicant_user_id = auth.uid()
    or public.is_admin()
    or public.has_grant(auth.uid(), 'admissions.review', 'admissions', null)
  );

-- ---------------------------------------------------------------------------
-- 2. Finance read paths: enrollments, subscriptions, dues, payments, profiles
-- ---------------------------------------------------------------------------
drop policy if exists enrollments_supervisor_finance_read on public.enrollments;
create policy enrollments_supervisor_finance_read on public.enrollments
  for select to authenticated
  using (
    public.has_grant(auth.uid(), 'finance.view', 'course', enrollments.course_id)
    or public.has_grant(auth.uid(), 'finance.manage', 'course', enrollments.course_id)
    or public.has_grant(auth.uid(), 'finance.view', 'all', null)
    or public.has_grant(auth.uid(), 'finance.manage', 'all', null)
  );

drop policy if exists subscriptions_supervisor_finance_read on public.subscriptions;
create policy subscriptions_supervisor_finance_read on public.subscriptions
  for select to authenticated
  using (
    exists (
      select 1
      from public.enrollments e
      where e.id = subscriptions.enrollment_id
        and (
          public.has_grant(auth.uid(), 'finance.view', 'course', e.course_id)
          or public.has_grant(auth.uid(), 'finance.manage', 'course', e.course_id)
          or public.has_grant(auth.uid(), 'finance.view', 'all', null)
          or public.has_grant(auth.uid(), 'finance.manage', 'all', null)
        )
    )
  );

drop policy if exists dues_supervisor_finance_read on public.dues;
create policy dues_supervisor_finance_read on public.dues
  for select to authenticated
  using (
    exists (
      select 1
      from public.subscriptions s
      join public.enrollments e on e.id = s.enrollment_id
      where s.id = dues.subscription_id
        and (
          public.has_grant(auth.uid(), 'finance.view', 'course', e.course_id)
          or public.has_grant(auth.uid(), 'finance.manage', 'course', e.course_id)
          or public.has_grant(auth.uid(), 'finance.view', 'all', null)
          or public.has_grant(auth.uid(), 'finance.manage', 'all', null)
        )
    )
  );

drop policy if exists payments_supervisor_finance_read on public.payments;
create policy payments_supervisor_finance_read on public.payments
  for select to authenticated
  using (
    exists (
      select 1
      from public.dues d
      join public.subscriptions s on s.id = d.subscription_id
      join public.enrollments e on e.id = s.enrollment_id
      where d.id = payments.due_id
        and (
          public.has_grant(auth.uid(), 'finance.view', 'course', e.course_id)
          or public.has_grant(auth.uid(), 'finance.manage', 'course', e.course_id)
          or public.has_grant(auth.uid(), 'finance.view', 'all', null)
          or public.has_grant(auth.uid(), 'finance.manage', 'all', null)
        )
    )
  );

drop policy if exists profiles_supervisor_finance_read on public.profiles;
create policy profiles_supervisor_finance_read on public.profiles
  for select to authenticated
  using (
    exists (
      select 1
      from public.enrollments e
      where e.student_id = profiles.id
        and (
          public.has_grant(auth.uid(), 'finance.view', 'course', e.course_id)
          or public.has_grant(auth.uid(), 'finance.manage', 'course', e.course_id)
          or public.has_grant(auth.uid(), 'finance.view', 'all', null)
          or public.has_grant(auth.uid(), 'finance.manage', 'all', null)
        )
    )
  );

-- ---------------------------------------------------------------------------
-- 3. Manual due: accept the approved finance.manage key (course/all scope)
--    while keeping the legacy finance.dues key for existing deployments.
-- ---------------------------------------------------------------------------
create or replace function public.create_manual_due(
  p_enrollment_id uuid,
  p_amount_minor bigint,
  p_currency text,
  p_due_on date,
  p_subscription_period text default 'monthly'
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_sub_id uuid;
  v_due_id uuid;
  v_period public.subscription_period;
  v_course_id uuid;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;

  select course_id into v_course_id from public.enrollments where id = p_enrollment_id;
  if v_course_id is null then
    raise exception 'enrollment not found';
  end if;

  if not (
    public.is_admin()
    or public.has_grant(v_actor, 'finance.manage', 'course', v_course_id)
    or public.has_grant(v_actor, 'finance.manage', 'all', null)
    or public.has_grant(v_actor, 'finance.dues', 'finance', null)
  ) then
    raise exception 'not authorized';
  end if;

  if p_currency not in ('EGP','SAR','AED') then
    raise exception 'invalid currency: only EGP, SAR, AED allowed' using errcode = '22000';
  end if;

  if p_amount_minor <= 0 then
    raise exception 'amount must be positive' using errcode = '22000';
  end if;

  begin
    v_period := p_subscription_period::public.subscription_period;
  exception when others then
    v_period := 'monthly'::public.subscription_period;
  end;

  select id into v_sub_id
    from public.subscriptions
    where enrollment_id = p_enrollment_id and currency = p_currency
    order by starts_on desc
    limit 1;

  if v_sub_id is null then
    insert into public.subscriptions (enrollment_id, amount_minor, currency, period, starts_on, created_by)
      values (p_enrollment_id, p_amount_minor, p_currency, v_period, coalesce(p_due_on, current_date), v_actor)
      returning id into v_sub_id;
  end if;

  insert into public.dues (subscription_id, due_on, amount_minor, currency, created_by)
    values (v_sub_id, p_due_on, p_amount_minor, p_currency, v_actor)
    returning id into v_due_id;

  return v_due_id;
end $$;

revoke all on function public.create_manual_due(uuid, bigint, text, date, text) from public;
grant execute on function public.create_manual_due(uuid, bigint, text, date, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Record payment: same approval model, scope derived from the due's course.
-- ---------------------------------------------------------------------------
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
  v_method public.payment_method;
  v_course_id uuid;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;

  select e.course_id into v_course_id
    from public.dues d
    join public.subscriptions s on s.id = d.subscription_id
    join public.enrollments e on e.id = s.enrollment_id
    where d.id = p_due_id;

  if v_course_id is null then
    raise exception 'due not found';
  end if;

  if not (
    public.is_admin()
    or public.has_grant(v_actor, 'finance.manage', 'course', v_course_id)
    or public.has_grant(v_actor, 'finance.manage', 'all', null)
    or public.has_grant(v_actor, 'finance.payments', 'finance', null)
  ) then
    raise exception 'not authorized';
  end if;

  -- A non-admin may only record a payment in their own name. Attributing a
  -- collection to another user would falsify the audit trail.
  if p_collected_by is not null and p_collected_by <> v_actor and not public.is_admin() then
    raise exception 'not authorized: collected_by must be the acting user';
  end if;

  select id into v_payment_id from public.payments where idempotency_key = p_idempotency_key;
  if v_payment_id is not null then return v_payment_id; end if;

  if p_method in ('branch_cash', 'cash') then
    v_method := 'branch_cash'::public.payment_method;
  elsif p_method in ('wallet', 'vodafone_cash') then
    v_method := 'wallet'::public.payment_method;
  elsif p_method = 'bank_transfer' then
    v_method := 'bank_transfer'::public.payment_method;
  elsif p_method = 'instapay' then
    v_method := 'instapay'::public.payment_method;
  else
    raise exception 'invalid payment method: %', p_method;
  end if;

  select d.*, s.currency as sub_currency, s.amount_minor as sub_amount
    into v_due
    from public.dues d
    join public.subscriptions s on s.id = d.subscription_id
    where d.id = p_due_id
    for update;
  if not found then raise exception 'due not found'; end if;

  if exists (select 1 from public.payments where due_id = p_due_id) then
    raise exception 'due already paid';
  end if;

  if p_amount_minor <> v_due.amount_minor then raise exception 'amount mismatch'; end if;
  if length(p_currency) <> 3 then raise exception 'invalid currency code'; end if;
  if p_currency <> v_due.currency then raise exception 'currency mismatch'; end if;

  insert into public.payments (due_id, amount_minor, currency, method, paid_at, collected_by, idempotency_key)
    values (p_due_id, p_amount_minor, p_currency, v_method, now(), coalesce(p_collected_by, v_actor), p_idempotency_key)
    returning id into v_payment_id;

  return v_payment_id;
end $$;

revoke all on function public.record_payment(uuid, bigint, text, text, text, uuid) from public;
grant execute on function public.record_payment(uuid, bigint, text, text, text, uuid) to authenticated;
