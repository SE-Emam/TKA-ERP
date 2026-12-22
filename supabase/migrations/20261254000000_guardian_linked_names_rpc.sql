-- ===========================================================================
-- Decision 9, tightened - a guardian reads a name, not a profile row
--
-- What 20261248000000 delivered: a row policy on public.profiles letting a
-- guardian read the row of an actively linked student, so the guardian desk
-- could show a name instead of TKA-STU-XXXXXXXX.
--
-- Rodaina's acceptance criteria: check what that policy actually exposes, and
-- if it is more than the name, use an RPC, a restricted view or safe column
-- grants, and test what a guardian can read.
--
-- What it exposed: the whole profiles row - id, display_name, preferred_locale,
-- created_at, updated_at. No identity data (that lives in student_private_data,
-- which no guardian policy reaches), but preferred_locale and the timestamps
-- are not the guardian's business, and the shape of `profiles` is free to grow.
-- Column grants cannot fix it: guardians and trainers are both `authenticated`,
-- so a grant that hides a column from a guardian hides it from the desk too.
--
-- So the row policy goes, and one function returns exactly two columns for
-- exactly the linked students:
--   * `public.guardian_linked_student_names()` - student_id and display_name,
--     nothing else, for an actively linked student of the calling guardian.
--
-- After this file a guardian who queries public.profiles directly reads their
-- own row only. The RLS suite asserts that, and asserts the function still
-- answers, so the screen keeps its names without the row.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. The row policy goes
-- ---------------------------------------------------------------------------
drop policy if exists profiles_guardian_linked_read on public.profiles;

-- ---------------------------------------------------------------------------
-- 2. Exactly the name, exactly the linked students
-- ---------------------------------------------------------------------------
create or replace function public.guardian_linked_student_names()
returns table (student_id uuid, display_name text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.display_name
    from public.guardian_links gl
    join public.profiles p on p.id = gl.student_id
   where gl.guardian_id = auth.uid()
     and gl.revoked_at is null
     and public.is_guardian();
$$;

comment on function public.guardian_linked_student_names() is
  'Decision 9 (tightened 2026-12-22): the display name of each actively linked student, and no other column. A revoked link stops answering immediately.';

revoke all on function public.guardian_linked_student_names() from public;
revoke all on function public.guardian_linked_student_names() from anon;
grant execute on function public.guardian_linked_student_names() to authenticated;

commit;
