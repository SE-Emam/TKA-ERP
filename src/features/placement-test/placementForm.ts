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
 * The first thing wrong with the form, named with the field it belongs to, or
 * null when the form can be submitted. One problem at a time: the person fixes
 * the field we point at, and the next submit points at the next one.
 */
export function checkPlacementForm(
  values: PlacementFormValues,
  consent: boolean,
  locale: string,
  mark: MarkMessage = leaveAsIs,
): PlacementFormProblem | null {
  const isAr = locale !== 'en';

  if (!nameIsTriple(values.name)) {
    return {
      field: 'name',
      message: mark(
        isAr ? 'اكتب الاسم ثلاثيًا: الاسم واسم الأب واسم الجد.' : 'Write the full name, all three parts.',
      ),
    };
  }
  if (!phoneLooksValid(values.phone)) {
    return {
      field: 'phone',
      message: mark(
        isAr ? 'رقم الهاتف أو واتساب غير صحيح.' : 'That phone or WhatsApp number does not look right.',
      ),
    };
  }
  if (!emailLooksValid(values.email)) {
    return {
      field: 'email',
      message: mark(isAr ? 'البريد الإلكتروني غير صحيح.' : 'That email address does not look right.'),
    };
  }
  const age = Number(values.age);
  if (!values.age.trim() || !ageIsAllowed(age)) {
    return {
      field: 'age',
      message: mark(
        isAr ? `الاختبار من ${MIN_AGE} إلى ${MAX_AGE} سنة.` : `The test is for ages ${MIN_AGE} to ${MAX_AGE}.`,
      ),
    };
  }
  if (!consent) {
    return {
      field: 'consent',
      message: mark(
        isAr
          ? 'لازم موافقة ولي الأمر على استخدام البيانات للتواصل بشأن النتيجة.'
          : 'Guardian consent is needed to use the details for contact about the result.',
      ),
    };
  }
  return null;
}
