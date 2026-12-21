// What each placement level is called, in each language.
//
// Owner decision (2026-12-21, replacing the 2026-12-20 decision that kept a
// second table for the printed certificate): the certificate prints the name the
// student read on their own screen. A parent who prints the certificate one click
// after the result screen must not meet a different name for the same level, so
// both read this one table.
//
// Pure module: no browser, no Supabase, so the names are tested directly.
export type Band = 'A1' | 'A2' | 'B1' | 'B2';

/** Level names as the interface shows them: Arabic pages read Arabic only. */
export const LEVEL_NAMES: Record<Band, { ar: string; en: string }> = {
  A1: { ar: 'المستوى الأول — البداية في الإنجليزية التقنية', en: 'Level 1 — Tech English Starter' },
  A2: { ar: 'المستوى الثاني — المستكشف التقني', en: 'Level 2 — Tech Explorer' },
  B1: { ar: 'المستوى الثالث — المتواصل التقني', en: 'Level 3 — Future Tech Communicator' },
  B2: { ar: 'المستوى الرابع — المحترف التقني', en: 'Level 4 — Tech Professional' },
};
