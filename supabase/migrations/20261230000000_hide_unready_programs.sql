-- Owner directive 2026-12-16: hide Digitalization (and free courses, which
-- never had a catalogue row) from public lists until fully prepared, then
-- re-show. Nothing is deleted: flipping published back to true restores
-- the registration picker entry. Tech Makers, Techno Math and Tech English
-- stay visible.
begin;
update public.courses set published = false where slug = 'digitalization';
update public.programs set published = false where slug = 'digitalization';
commit;
