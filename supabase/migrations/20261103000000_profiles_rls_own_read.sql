-- RLS: a user may read only their own profile row.
-- Broader policies (roles, grants, academic, finance, ...) remain default-deny
-- until the owner-approved grant matrix (15-agent-execution-plan §5) is closed.
-- Do not add policies that depend on client metadata.

alter table public.profiles enable row level security;
alter table public.profiles force row level security;

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own
  on public.profiles
  for select
  to authenticated
  using (id = auth.uid());

-- No insert/update/delete policy: profile rows are created by a trusted
-- function (handle_new_user) and updated only through approved flows.
comment on policy profiles_select_own on public.profiles is
  'Users read their own profile only. Broader access requires the approved grant matrix.';
