-- Owner correction 2026-12-16: Tech Makers is three age categories
-- (Explorers 8-10, Builders 11-13, Innovators 14-16) and Techno Math is
-- 7-14 only. Tech English (8-18) and Digitalization (20-30) unchanged
-- pending owner confirmation.
begin;
update public.courses set min_age=7, max_age=14 where slug='techno-math';
insert into public.courses (program_id, slug, title, mode, published, min_age, max_age)
select p.id, v.slug, v.title, 'approval_required'::public.course_mode, true, v.min_age, v.max_age
from (values
  ('tech-makers-explorers','Tech Makers – Explorers',8,10),
  ('tech-makers-builders','Tech Makers – Builders',11,13),
  ('tech-makers-innovators','Tech Makers – Innovators',14,16)
) as v(slug,title,min_age,max_age)
join public.programs p on p.slug='tech-makers'
on conflict (slug) do update set program_id=excluded.program_id, title=excluded.title,
  mode=excluded.mode, published=excluded.published, min_age=excluded.min_age, max_age=excluded.max_age;
update public.courses set published=false where slug='tech-makers';
commit;
