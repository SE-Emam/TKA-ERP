-- ===========================================================================
-- TECH ENGLISH: NO AGE BAND (owner decision, 2026-12-16)
-- ===========================================================================
-- The owner confirmed that Tech English has no confirmed age band. Until it is
-- confirmed, the programme must make no age claim anywhere: not on its page, not
-- in the registration wizard, and not as a preselected range in the age check.
--
-- The band is data, not copy: src/app/publicPages.tsx renders the age line from
-- courses.min_age / courses.max_age, and a null band now renders nothing at all
-- (the previous "all ages" fallback was itself a claim and is gone).
--
-- This migration only clears the two values for the Tech English course. It does
-- not touch any other programme and invents no replacement band. It is
-- idempotent: re-running it converges on nulls.
--
-- Applying it needs the hosted project's owner (or a migration run against it).
-- It is NOT applied by this patch.
-- ===========================================================================

begin;

update public.courses
   set min_age = null,
       max_age = null
 where slug = 'tech-english';

commit;
