-- Tech English age band: 7-18 (owner decision 2026-12-19, adopted in the
-- approved registration plan rev 7, 2026-12-20).
--
-- 20261232000000_tech_english_no_age_band.sql removed the earlier "all ages"
-- fallback, because "all ages" is a claim in its own right, and left the row
-- with no band at all. The owner has since confirmed the band, so this data
-- update puts it in place. Nothing else changes: the form and the programme page
-- already read min_age and max_age, so the age line returns on the Tech English
-- page and the date-of-birth check applies to it like the other three
-- programmes.
--
-- Idempotent: a fixed UPDATE to fixed values.

update public.courses
   set min_age = 7,
       max_age = 18
 where slug = 'tech-english';

-- A guard, not a gate: a course may legitimately carry no band (the plan allows
-- it), but this one now must carry this band. If a later change half-writes the
-- row, the migration fails loudly instead of shipping a wrong age claim.
do $$
begin
  if exists (
    select 1 from public.courses
    where slug = 'tech-english'
      and (min_age is distinct from 7 or max_age is distinct from 18)
  ) then
    raise exception 'tech-english must carry the 7-18 band';
  end if;
end;
$$;
