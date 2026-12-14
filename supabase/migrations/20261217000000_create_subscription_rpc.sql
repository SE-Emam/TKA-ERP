-- Explicit manual subscription creation. A subscription does not imply a due;
-- every due remains a separate, manually initiated operation.

create or replace function public.create_subscription(
  p_enrollment_id uuid,
  p_amount_minor bigint,
  p_currency text,
  p_period public.subscription_period,
  p_starts_on date,
  p_ends_on date default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_course_id uuid;
  v_subscription_id uuid;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;
  select course_id into v_course_id from public.enrollments where id = p_enrollment_id;
  if v_course_id is null then raise exception 'enrollment_not_found'; end if;
  if not (
    public.is_admin()
    or public.has_grant(v_actor, 'finance.manage', 'course', v_course_id)
    or public.has_grant(v_actor, 'finance.manage', 'all', null)
  ) then raise exception 'not authorized: finance.manage grant required'; end if;
  if p_amount_minor is null or p_amount_minor <= 0 then raise exception 'invalid_amount'; end if;
  if p_currency is null or p_currency not in ('EGP', 'SAR', 'AED') then raise exception 'invalid_currency'; end if;
  if p_period is null then raise exception 'invalid_period'; end if;
  if p_starts_on is null then raise exception 'starts_on_required'; end if;
  if p_ends_on is not null and p_ends_on < p_starts_on then raise exception 'invalid_date_range'; end if;

  insert into public.subscriptions (
    enrollment_id, amount_minor, currency, period, starts_on, ends_on, created_by
  ) values (
    p_enrollment_id, p_amount_minor, p_currency, p_period, p_starts_on, p_ends_on, v_actor
  ) returning id into v_subscription_id;

  perform public.log_audit_event(
    'finance.subscription_create', 'subscription', v_subscription_id, '{}'::jsonb
  );
  return v_subscription_id;
end;
$$;

revoke all on function public.create_subscription(uuid, bigint, text, public.subscription_period, date, date) from public, anon;
grant execute on function public.create_subscription(uuid, bigint, text, public.subscription_period, date, date) to authenticated;
