// What the placement form accepts, and what it says when it does not.
//
// The messages here are written for the person filling the form, in the language
// the interface is open in. They are marked as final through humanMessage, so the
// shared error panel cannot replace them with a generic fallback: before this
// lived here, the English messages fell through to "Unable to complete the
// operation" while the Arabic ones survived only because the humanizer passes any
// Arabic text through untouched (UX report, finding 1).
//
// Pure module: no browser, no Supabase and no imports, so the form rules are
// tested directly. The caller passes in how a message is marked as final (the
// page passes humanMessage), which keeps that wiring visible at the call site
// instead of hidden inside a validator.

export const MIN_AGE = 7;
export const MAX_AGE = 18;

export type PlacementFormField = 'name' | 'phone' | 'email' | 'age' | 'consent';

export interface PlacementFormValues {
  name: string;
  phone: string;
  email: string;
  age: string;
}

export interface PlacementFormProblem {
  field: PlacementFormField;
  message: string;
}

/** How a message is marked as final before the error panel sees it. */
export type MarkMessage = (message: string) => string;

const leaveAsIs: MarkMessage = (message) => message;

export function nameIsTriple(value: string): boolean {
  const words = value.trim().split(/\s+/).filter(Boolean);
  return words.length >= 3 && words.every((word) => word.length >= 2);
}

export function emailLooksValid(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

export function phoneLooksValid(value: string): boolean {
  const digits = value.replace(/\D/g, '');
  return digits.length >= 8 && digits.length <= 15;
}

export function ageIsAllowed(value: number): boolean {
  return Number.isInteger(value) && value >= MIN_AGE && value <= MAX_AGE;
}

/**
 * Everything wrong with the form, each problem named with the field it belongs
 * to. Empty when the form can be submitted. All of them at once: a person who
 * left the name, the phone and the consent blank sees three messages after one
 * submit, instead of one message and two more submits.
 */
export function checkPlacementFormAll(
  values: PlacementFormValues,
  consent: boolean,
  locale: string,
  mark: MarkMessage = leaveAsIs,
): PlacementFormProblem[] {
  const isAr = locale !== 'en';
  const problems: PlacementFormProblem[] = [];

  if (!nameIsTriple(values.name)) {
    problems.push({
      field: 'name',
      message: mark(
        isAr ? 'اكتب الاسم ثلاثيًا: الاسم واسم الأب واسم الجد.' : 'Write the full name, all three parts.',
      ),
    });
  }
  if (!phoneLooksValid(values.phone)) {
    problems.push({
      field: 'phone',
      message: mark(
        isAr ? 'رقم الهاتف أو واتساب غير صحيح.' : 'That phone or WhatsApp number does not look right.',
      ),
    });
  }
  if (!emailLooksValid(values.email)) {
    problems.push({
      field: 'email',
      message: mark(isAr ? 'البريد الإلكتروني غير صحيح.' : 'That email address does not look right.'),
    });
  }
  const age = Number(values.age);
  if (!values.age.trim() || !ageIsAllowed(age)) {
    problems.push({
      field: 'age',
      message: mark(
        isAr ? `الاختبار من ${MIN_AGE} إلى ${MAX_AGE} سنة.` : `The test is for ages ${MIN_AGE} to ${MAX_AGE}.`,
      ),
    });
  }
  if (!consent) {
    problems.push({
      field: 'consent',
      message: mark(
        isAr
          ? 'لازم موافقة ولي الأمر على استخدام البيانات للتواصل بشأن النتيجة.'
          : 'Guardian consent is needed to use the details for contact about the result.',
      ),
    });
  }
  return problems;
}

/**
 * The first thing wrong with the form, for callers that want one problem at a
 * time. The page shows every problem, so it calls checkPlacementFormAll.
 */
export function checkPlacementForm(
  values: PlacementFormValues,
  consent: boolean,
  locale: string,
  mark: MarkMessage = leaveAsIs,
): PlacementFormProblem | null {
  return checkPlacementFormAll(values, consent, locale, mark)[0] ?? null;
}
