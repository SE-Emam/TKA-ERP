-- The admissions intake gate (owner decision 2026-12-16).
--
-- Same shape as the guardian contact gate: one row owns the answer, a security
-- definer function reads it, and the write path asks that function. Closed is
-- the default, so a fresh database admits nobody until the owner opens it, and
-- opening it later is one UPDATE with no deploy.
--
-- Idempotent: every statement is guarded or uses "if not exists" semantics.

create table if not exists public.admissions_config (
  id smallint primary key default 1,
  accepting boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint admissions_config_single_row check (id = 1)
);

alter table public.admissions_config enable row level security;

insert into public.admissions_config (id, accepting)
values (1, false)
on conflict (id) do nothing;

create or replace function public.admissions_accepting() returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select accepting from public.admissions_config where id = 1), false);
$$;

revoke all on function public.admissions_accepting() from public;
grant execute on function public.admissions_accepting() to anon, authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'admissions_config'
      and policyname = 'admissions_config_admin_read'
  ) then
    create policy admissions_config_admin_read on public.admissions_config
      for select to authenticated using (public.is_admin());
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'admissions_config'
      and policyname = 'admissions_config_admin_update'
  ) then
    create policy admissions_config_admin_update on public.admissions_config
      for update to authenticated using (public.is_admin()) with check (public.is_admin());
  end if;
end;
$$;

-- The public form needs to know the answer, nothing else about the row.
revoke all on public.admissions_config from anon;
grant execute on function public.admissions_accepting() to anon;
