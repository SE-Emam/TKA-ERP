-- ===========================================================================
-- PUBLIC PROGRAM CATALOG (owner-directed, Nov 05, 2026)
-- ===========================================================================
-- The public registration picker reads `courses` where published = true and
-- mode = 'approval_required'. Until now the linked project only carried
-- synthetic `Demo Course *` rows, so the React wizard could not show the four
-- programs that the static pages already publish, and the owner directive
-- ("التحول الرقمي من ٢٠ الي ٣٠") had no database row to apply to.
--
-- This migration seeds/updates exactly the four public programs and one
-- standard approval-mode course per program. Age bands are owner-controlled
-- values mirrored in `web/pages.js` (PROGRAM_AGE):
--   Tech Makers 8–18 · Techno Math 10–20 · Tech English 8–18 ·
--   Digitalization 20–30.
--
-- `free-courses` is intentionally absent: free-mode courses never appear in
-- the registration picker.
--
-- The statement is idempotent: it matches existing rows by slug and updates
-- them, so re-running or applying it to a project that already has these
-- programs converges instead of duplicating.
-- ===========================================================================

begin;

insert into public.programs (slug, title, published)
values
  ('tech-makers',   'Tech Makers',   true),
  ('techno-math',   'Techno Math',   true),
  ('tech-english',  'Tech English',  true),
  ('digitalization', 'Digitalization', true)
on conflict (slug) do update
  set title = excluded.title,
      published = excluded.published;

insert into public.courses (program_id, slug, title, mode, published, min_age, max_age)
select
  p.id,
  v.slug,
  v.title,
  'approval_required'::public.course_mode,
  true,
  v.min_age,
  v.max_age
from (values
  ('tech-makers',    'tech-makers',    'Tech Makers',    8,  18),
  ('techno-math',    'techno-math',    'Techno Math',    10, 20),
  ('tech-english',   'tech-english',   'Tech English',   8,  18),
  ('digitalization', 'digitalization', 'Digitalization', 20, 30)
) as v(program_slug, slug, title, min_age, max_age)
join public.programs p on p.slug = v.program_slug
on conflict (slug) do update
  set program_id = excluded.program_id,
      title = excluded.title,
      mode = excluded.mode,
      published = excluded.published,
      min_age = excluded.min_age,
      max_age = excluded.max_age;

commit;
