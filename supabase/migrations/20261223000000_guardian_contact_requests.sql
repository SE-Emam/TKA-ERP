-- ===========================================================================
-- GUARDIAN CONTACT REQUESTS — minimal first-contact intake, closed by default
-- ===========================================================================
-- Owner direction (Rodaina, Telegram 2026-12-14/15): a new visitor cannot
-- register today. The admissions wizard needs a signed-in account and there is
-- no self-service signup, so a family arriving from an ad is stopped at Submit.
-- This table is the smallest intake that still lets the academy follow up:
-- guardian name, one phone number, the programme they asked about, and an
-- explicit consent flag.
--
-- Deliberately absent: national ID, date of birth, home address, student full
-- name, documents, prices. Those belong to the staff-assisted registration
-- that follows the first call, on the approved encrypted path.
--
-- ORDERING: this migration is versioned 20261223000000 so it lands after A1
-- (20261218000000), A2 (20261219000000), A8 (20261220000000), A12
-- (20261221000000) and A5 (20261222000000). It requires A5's
-- public.is_current_account_active() for the suspended-account guard at the end.
--
-- THE INTAKE SHIPS CLOSED. A public write path is not launch-ready until three
-- things exist that this migration cannot supply: a trusted, rate-limited write
-- path (edge function or hosting-level limiting, not the per-phone database cap
-- below), a verified staff follow-up process, and an approved retention and
-- access policy. So the insert policy also requires
-- public.contact_requests_accepting(), which reads a single row that starts
-- false. Whatever the UI does, the database refuses the write until an
-- administrator opens the gate.
--
-- Access model (least privilege):
--   * anon / authenticated: INSERT only, on the five intake columns, and only
--     while the gate is open and the referenced course is published. No SELECT,
--     no UPDATE, no DELETE, so a visitor can never read another family's
--     contact details back out. PostgREST `return=representation` needs SELECT
--     and is therefore refused; the app inserts with `return=minimal`.
--   * anon / authenticated: EXECUTE on contact_requests_accepting(), a boolean
--     with no row data, so the page can state honestly whether the form is open.
--   * staff (admin, or an active `admissions.review` grant): SELECT, and UPDATE
--     of the status column only.
--   * the gate itself: readable by nobody through the Data API, switchable by
--     an administrator only.
--   * no role holds DELETE: a request is closed by status so the trail stays.
--
-- The guardian phone is stored as the normalized digits the client sends
-- (`+201012345678`). It is personal data: readable only by the staff roles
-- above. Field-level encryption needs key management (Vault) and is a separate
-- work order; this migration deliberately adds no key or secret.
-- ===========================================================================

begin;

create table if not exists public.contact_requests (
  id uuid primary key default gen_random_uuid(),
  course_id uuid references public.courses(id) on delete restrict,
  guardian_name text not null,
  phone text not null,
  locale text not null default 'ar',
  consent_given boolean not null default false,
  status text not null default 'new',
  created_at timestamptz not null default now(),
  constraint contact_requests_guardian_name_length
    check (char_length(btrim(guardian_name)) between 2 and 80),
  constraint contact_requests_phone_format
    check (phone ~ '^\+?[0-9]{8,15}$'),
  constraint contact_requests_locale_allowed
    check (locale in ('ar', 'en')),
  constraint contact_requests_consent_required
    check (consent_given),
  constraint contact_requests_status_allowed
    check (status in ('new', 'contacted', 'closed'))
);

comment on table public.contact_requests is
  'Minimal first-contact intake: guardian name, phone, programme, consent. No national ID, date of birth, address or student details. Writes are refused while the activation gate is closed.';

create index if not exists contact_requests_status_created_idx
  on public.contact_requests (status, created_at desc);

-- ---------------------------------------------------------------------------
-- Activation gate: one row, closed until an administrator opens it.
-- ---------------------------------------------------------------------------
create table if not exists public.contact_requests_config (
  id integer primary key default 1,
  accepting boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete restrict,
  constraint contact_requests_config_single_row check (id = 1)
);

insert into public.contact_requests_config (id, accepting)
values (1, false)
on conflict (id) do nothing;

-- The gate is not readable through the Data API by any client role; the only
-- public view of it is the boolean function below.
revoke all on table public.contact_requests_config from anon, authenticated;

alter table public.contact_requests_config enable row level security;
alter table public.contact_requests_config force row level security;

-- An administrator may read the gate and move it. The read policy is required
-- for the write to work at all: an UPDATE that names a row reads it, and the
-- read is filtered by the SELECT policies. No other role has a policy here, so
-- the gate row is invisible to everyone else.
drop policy if exists contact_requests_config_admin_read on public.contact_requests_config;
create policy contact_requests_config_admin_read on public.contact_requests_config
  for select to authenticated
  using (public.is_admin());

drop policy if exists contact_requests_config_admin_update on public.contact_requests_config;
create policy contact_requests_config_admin_update on public.contact_requests_config
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create or replace function public.contact_requests_accepting() returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select accepting from public.contact_requests_config where id = 1),
    false
  );
$$;

revoke all on function public.contact_requests_accepting() from public;
grant execute on function public.contact_requests_accepting() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Abuse control: one phone number may open at most 5 requests in 24 hours.
-- This is a database guard, not a substitute for edge rate limiting: it does
-- not stop an attacker cycling numbers, so it does not make the intake
-- launch-ready on its own.
-- ---------------------------------------------------------------------------
create or replace function public.contact_requests_throttle() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recent integer;
begin
  select count(*) into v_recent
    from public.contact_requests
   where phone = new.phone
     and created_at > now() - interval '24 hours';

  if v_recent >= 5 then
    raise exception 'contact_request_rate_limited' using errcode = 'PT429';
  end if;

  return new;
end;
$$;

revoke all on function public.contact_requests_throttle() from public, anon, authenticated;

drop trigger if exists contact_requests_throttle on public.contact_requests;
create trigger contact_requests_throttle
  before insert on public.contact_requests
  for each row execute function public.contact_requests_throttle();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.contact_requests enable row level security;
alter table public.contact_requests force row level security;

-- A public visitor may only create a fresh, consented request, only while the
-- gate is open, and only against a programme that is actually published.
drop policy if exists contact_requests_public_insert on public.contact_requests;
create policy contact_requests_public_insert on public.contact_requests
  for insert to anon, authenticated
  with check (
    public.contact_requests_accepting()
    and status = 'new'
    and consent_given
    and (
      contact_requests.course_id is null
      or exists (
        select 1
          from public.courses c
         where c.id = contact_requests.course_id
           and c.published
           and c.mode = 'approval_required'
      )
    )
  );

-- Staff read: the administrator, or a supervisor holding an active
-- admissions.review grant (same rule the admissions queue uses).
drop policy if exists contact_requests_staff_read on public.contact_requests;
create policy contact_requests_staff_read on public.contact_requests
  for select to authenticated
  using (
    public.is_admin()
    or public.has_grant(auth.uid(), 'admissions.review', 'admissions', null)
  );

-- Staff update: moving a request through new -> contacted -> closed.
drop policy if exists contact_requests_staff_update on public.contact_requests;
create policy contact_requests_staff_update on public.contact_requests
  for update to authenticated
  using (
    public.is_admin()
    or public.has_grant(auth.uid(), 'admissions.review', 'admissions', null)
  )
  with check (
    public.is_admin()
    or public.has_grant(auth.uid(), 'admissions.review', 'admissions', null)
  );

-- ---------------------------------------------------------------------------
-- Privileges. Nothing is inherited: both tables are created after the global
-- grant pass, so the explicit grants below are the whole permission set.
-- ---------------------------------------------------------------------------
revoke all on table public.contact_requests from anon, authenticated;

grant insert (course_id, guardian_name, phone, locale, consent_given)
  on public.contact_requests to anon, authenticated;
grant select on public.contact_requests to authenticated;
grant update (status) on public.contact_requests to authenticated;

-- Column privileges for the gate row; the RLS policies above limit every read
-- and write to an administrator.
grant select on public.contact_requests_config to authenticated;
grant update (accepting, updated_at, updated_by)
  on public.contact_requests_config to authenticated;

-- ---------------------------------------------------------------------------
-- Suspended-account guard (A5), applied here because of the ordering.
-- A5 sweeps the tables that exist when it runs; this migration sorts after it,
-- so without these two policies a suspended signed-in account could read the
-- queue and move the gate, reopening A5 through the new tables. Restrictive, so
-- it narrows whatever the permissive policies above allow.
-- Depends on public.is_current_account_active() from A5: apply this migration
-- only in a database where A5 is present.
-- ---------------------------------------------------------------------------
drop policy if exists account_active_guard on public.contact_requests;
create policy account_active_guard on public.contact_requests
  as restrictive for all to authenticated
  using (public.is_current_account_active())
  with check (public.is_current_account_active());

drop policy if exists account_active_guard on public.contact_requests_config;
create policy account_active_guard on public.contact_requests_config
  as restrictive for all to authenticated
  using (public.is_current_account_active())
  with check (public.is_current_account_active());

commit;
