// Registration preselection: a programme page links to
// /admissions?program=<id>&track=<track>. Resolve that pair to the published
// course slug the admissions form must preselect. Anything unknown or closed
// resolves to '' so the form simply asks normally — never guess a track.

export const TECH_MAKERS_TRACKS = ['explorers', 'builders', 'innovators'] as const;
export type TechMakersTrack = (typeof TECH_MAKERS_TRACKS)[number];

// Programmes whose registration is a single published course (no sub-track).
const SINGLE_COURSE_PROGRAMS = new Set(['techno-math', 'tech-english']);

/**
 * Programmes whose public address the owner closed (2026-12-21).
 *
 * They have no page, no link in any list and no sitemap entry, so nothing may
 * preselect them either: a saved /admissions?program=digitalization link is the
 * one entry that would otherwise survive the closure, and the admissions form
 * matches a raw course id as well as a resolved slug, so the live catalogue
 * could still carry a row with one of these ids (decision memo D-02.5).
 */
export const CLOSED_PROGRAMME_SLUGS: ReadonlySet<string> = new Set(['digitalization', 'free-courses']);

export function isClosedProgrammeSlug(slug: string | null | undefined): boolean {
  return CLOSED_PROGRAMME_SLUGS.has((slug ?? '').trim().toLowerCase());
}

export function resolveRegistrationCourseSlug(
  program: string | null | undefined,
  track: string | null | undefined,
): string {
  const p = (program ?? '').trim().toLowerCase();
  const t = (track ?? '').trim().toLowerCase();
  if (isClosedProgrammeSlug(p)) return '';
  if (p === 'tech-makers') {
    return (TECH_MAKERS_TRACKS as readonly string[]).includes(t) ? `tech-makers-${t}` : '';
  }
  if (SINGLE_COURSE_PROGRAMS.has(p)) return p;
  // Direct published course slug passed as the programme (e.g. a track course).
  if (/^tech-makers-(explorers|builders|innovators)$/.test(p)) return p;
  return '';
}
