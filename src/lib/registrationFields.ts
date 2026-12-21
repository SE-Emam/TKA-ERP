// Registration field rules, the two new choices, and the one age message.
//
// Kept out of the page so the rules can be tested without a browser: the page
// renders, this module decides. Every message here is written twice, in the
// voice of the form's existing copy — what is wrong and what to do — and the
// Arabic carries no Latin characters and no digits beside Arabic words.
//
// Owner decisions behind it (approved plan rev 7, 2026-12-20):
//   * D7 (05:56): two separate name fields, one Arabic and one English, both
//     required, each validated in its own script.
//   * D2 (05:49): offline study appears in the form and is marked not available
//     until the owner opens it; the server refuses it independently.
//   * Section 2: the age message states the age and the band in the family's own
//     language, then says what to do — choose another programme, correct the
//     date, or ask on WhatsApp.

export type Locale = 'ar' | 'en';

export type StudyMode = 'online' | 'offline';
export type StudyPrivacy = 'group' | 'private';

/** Arabic letters, the space and the hyphen. No Latin letters, no digits. */
export const ARABIC_NAME_PATTERN = /^[\u0621-\u064A\s-]*$/;

export const ARABIC_NAME_MIN_PARTS = 2;
export const ARABIC_NAME_MIN_LENGTH = 5;

/**
 * The Arabic name rule, as one message. Empty string means the value is good.
 * Order matters: an empty field gets the simplest sentence, and a value with
 * Latin letters or digits gets the sentence that says what to remove.
 */
export function arabicNameError(value: string, locale: Locale): string {
  const ar = locale === 'ar';
  const trimmed = value.trim();

  if (!trimmed) {
    return ar ? 'الاسم بالعربي مطلوب.' : 'The Arabic name is required.';
  }
  if (!ARABIC_NAME_PATTERN.test(trimmed)) {
    return ar
      ? 'الاسم بالعربي بحروف عربية فقط، من غير أرقام أو حروف إنجليزية.'
      : 'The Arabic name uses Arabic letters only — no digits and no English letters.';
  }
  // A compound name may join its parts with a space or a hyphen.
  const parts = trimmed.split(/[\s-]+/).filter(Boolean);
  if (parts.length < ARABIC_NAME_MIN_PARTS) {
    return ar
      ? 'اكتب الاسم بالعربي كامل: الاسم الأول واسم العائلة على الأقل.'
      : 'Write the full Arabic name: at least a first name and a family name.';
  }
  if (trimmed.replace(/\s/g, '').length < ARABIC_NAME_MIN_LENGTH) {
    return ar
      ? 'الاسم بالعربي قصير جدًا. اكتب الاسم كامل زي ما هو مكتوب في شهادة الميلاد.'
      : 'The Arabic name is too short. Write it in full, as it appears on the birth certificate.';
  }
  return '';
}

export function isStudyMode(value: string): value is StudyMode {
  return value === 'online' || value === 'offline';
}

export function isStudyPrivacy(value: string): value is StudyPrivacy {
  return value === 'group' || value === 'private';
}

/**
 * The Arabic name of each published course, in words a family recognises.
 *
 * These are the names the site already publishes (the programme cards and the
 * Tech Makers track cards), assembled so the Arabic page never prints a Latin
 * programme title inside an Arabic sentence. A course with no entry falls back
 * to the database title, and the Arabic age message then says "البرنامج
 * المختار" rather than mixing scripts.
 */
export const ARABIC_PROGRAMME_NAMES: Readonly<Record<string, string>> = {
  'tech-makers-explorers': 'مسار المستكشفين في تك ميكرز',
  'tech-makers-builders': 'مسار الصنّاع في تك ميكرز',
  'tech-makers-innovators': 'مسار المبتكرين في تك ميكرز',
  'techno-math': 'تكنو ماث',
  'tech-english': 'تك إنجلش',
};

/**
 * The English name of each published course, keyed the same way.
 *
 * The database title is the Arabic one, so an English page that printed it named
 * the programme in Arabic inside an English sentence. These are the names the
 * site already publishes in English (the programme cards and the Tech Makers
 * track cards), so nothing new is invented.
 */
export const ENGLISH_PROGRAMME_NAMES: Readonly<Record<string, string>> = {
  'tech-makers-explorers': 'Tech Makers – Explorers',
  'tech-makers-builders': 'Tech Makers – Builders',
  'tech-makers-innovators': 'Tech Makers – Innovators',
  'techno-math': 'Techno Math',
  'tech-english': 'Tech English',
};

/** The programme name to print on the page, in the page's language. */
export function programmeLabel(
  course: { slug: string; title: string },
  locale: Locale,
): string {
  if (locale === 'en') return ENGLISH_PROGRAMME_NAMES[course.slug] ?? course.title;
  return ARABIC_PROGRAMME_NAMES[course.slug] ?? course.title;
}

/** The name the Arabic age message may use: Arabic only, or the generic noun. */
function arabicProgrammeName(course: { slug: string; title: string }): string {
  return ARABIC_PROGRAMME_NAMES[course.slug] ?? 'البرنامج المختار';
}

export interface AgeBandMessageArgs {
  age: number;
  minAge: number | null;
  maxAge: number | null;
  course: { slug: string; title: string };
  locale: Locale;
}

/**
 * The sentence a family reads when the student's age is outside the selected
 * programme's band. Four shapes, because the data allows four: a two-sided
 * band, a minimum only, a maximum only, and no band at all (no message).
 */
export function ageBandMessage({ age, minAge, maxAge, course, locale }: AgeBandMessageArgs): string {
  const ar = locale === 'ar';

  if (minAge === null && maxAge === null) return '';

  const nextStepAr =
    'لو في برنامج مناسب لعمر الطالب في القائمة، ارجع لخطوة البرنامج واختاره. ' +
    'ولو تاريخ الميلاد اتكتب بالغلط، صححه من نفس الخطوة. ' +
    'ولو محتاج مساعدة في اختيار البرنامج المناسب، كلمنا على واتساب الأكاديمية وإحنا نساعدك.';
  const nextStepEn =
    "If there is a programme that fits the student's age in the list, go back to the programme step and choose it. " +
    'If the date of birth was entered by mistake, correct it there. ' +
    'If you need help choosing the right programme, message the academy on WhatsApp and we will help.';

  if (ar) {
    const programme = arabicProgrammeName(course);
    const range =
      minAge !== null && maxAge !== null
        ? `مخصص من ${minAge} إلى ${maxAge} سنة`
        : minAge !== null
          ? `مخصص من ${minAge} سنة فأكثر`
          : `مخصص حتى ${maxAge} سنة`;
    return `الطالب عمره ${age} سنة، و${programme} ${range}. ${nextStepAr}`;
  }

  const programme = ENGLISH_PROGRAMME_NAMES[course.slug] ?? course.title;
  const range =
    minAge !== null && maxAge !== null
      ? `is for ages ${minAge} to ${maxAge}`
      : minAge !== null
        ? `is for ages ${minAge} and above`
        : `is for ages up to ${maxAge}`;
  return `The student is ${age} years old, and ${programme} ${range}. ${nextStepEn}`;
}

/** The band as a short phrase, for the footnotes under the pickers. */
export function ageBandPhraseFor(
  course: { min_age: number | null; max_age: number | null },
  locale: Locale,
): string {
  const { min_age: minAge, max_age: maxAge } = course;
  if (minAge === null && maxAge === null) return '';
  if (locale === 'ar') {
    if (minAge !== null && maxAge !== null) return `من ${minAge} إلى ${maxAge} سنة`;
    if (minAge !== null) return `من ${minAge} سنة فأكثر`;
    return `حتى ${maxAge} سنة`;
  }
  if (minAge !== null && maxAge !== null) return `${minAge}–${maxAge} years`;
  if (minAge !== null) return `${minAge} years and above`;
  return `up to ${maxAge} years`;
}
