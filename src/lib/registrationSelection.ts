// Registration preselection: a programme page links to
// /admissions?program=<id>&track=<track>. Resolve that pair to the published
// course slug the admissions form must preselect. Anything unknown or hidden
// resolves to '' so the form simply asks normally — never guess a track.

export const TECH_MAKERS_TRACKS = ['explorers', 'builders', 'innovators'] as const;
export type TechMakersTrack = (typeof TECH_MAKERS_TRACKS)[number];

// Programmes whose registration is a single published course (no sub-track).
const SINGLE_COURSE_PROGRAMS = new Set(['techno-math', 'tech-english']);

export function resolveRegistrationCourseSlug(
  program: string | null | undefined,
  track: string | null | undefined,
): string {
  const p = (program ?? '').trim().toLowerCase();
  const t = (track ?? '').trim().toLowerCase();
  if (p === 'tech-makers') {
    return (TECH_MAKERS_TRACKS as readonly string[]).includes(t) ? `tech-makers-${t}` : '';
  }
  if (SINGLE_COURSE_PROGRAMS.has(p)) return p;
  // Direct published course slug passed as the programme (e.g. a track course).
  if (/^tech-makers-(explorers|builders|innovators)$/.test(p)) return p;
  return '';
}
