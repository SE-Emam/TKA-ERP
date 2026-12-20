// What each placement level is called, in each language.
//
// Owner decision (2026-12-20): level names are Arabic on Arabic pages and
// English on English pages, and the printed certificate keeps the wording it
// has always shown. The two tables below are separate on purpose: the first is
// interface copy and follows the page's language, the second is the wording on a
// document that has already been issued, so it does not move when the interface
// does.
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

/**
 * The wording a printed certificate has always carried. Deliberately unchanged:
 * a certificate is a document, and changing how a level reads on it changes what
 * an already-issued one appears to say.
 */
export const CERTIFICATE_LEVEL_NAMES: Record<Band, { ar: string; en: string }> = {
  A1: { ar: 'المستوى الأول — Tech English Starter', en: 'Level 1 — Tech English Starter' },
  A2: { ar: 'المستوى الثاني — Tech Explorer', en: 'Level 2 — Tech Explorer' },
  B1: { ar: 'المستوى الثالث — Future Tech Communicator', en: 'Level 3 — Future Tech Communicator' },
  B2: { ar: 'المستوى الرابع — Tech Professional', en: 'Level 4 — Tech Professional' },
};
