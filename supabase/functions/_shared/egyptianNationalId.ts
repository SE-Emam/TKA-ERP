// The Egyptian national ID carries its holder's date of birth, so a student who
// was admitted without a public application still has a date to save: the number
// itself. This module reads that date, and it is deliberately the only place that
// knows the number's structure.
//
// What is a hard rejection and what is only a signal:
//   * Hard: fourteen digits, a century digit of 2 or 3, a calendar date that
//     exists, a date that is not in the future, and a governorate code that is
//     one the numbering uses. Those are structural: if one fails, the number is
//     not an Egyptian national ID and no date can be read from it.
//   * Signal only: the check digit. The weighted rule below is the one commonly
//     described, and I could not confirm it against a canonical reference from
//     here, so it never rejects anything. A false rejection turns a real family
//     away at the form, which is worse than accepting a malformed number that the
//     sealed application already contradicts. The result is returned so a caller
//     can log or flag it.
//
// Nothing here returns, logs or embeds the number itself.

export type BirthDateProblem = 'invalid_number' | 'impossible_date';

export interface DerivedBirthDate {
  ok: true;
  /** The date of birth the number carries, as YYYY-MM-DD. */
  birthDate: string;
  /** Whether the commonly described check digit agrees. A signal, never a gate. */
  checkDigitHolds: boolean;
}

export interface DerivationFailure {
  ok: false;
  reason: BirthDateProblem;
}

/** The governorate codes the numbering uses: 01-35, and 88 for born abroad. */
const GOVERNORATE_CODES = new Set([
  ...Array.from({ length: 35 }, (_, i) => String(i + 1).padStart(2, '0')),
  '88',
]);

/** Fourteen digits and nothing else. */
function digitsOf(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const digits = String(value).replace(/\D/g, '');
  return digits.length === 14 ? digits : null;
}

/** A real calendar date, written the way the rest of the system writes dates. */
function realDate(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * The weighted rule as commonly described: the first thirteen digits are
 * weighted, summed, and the remainder modulo eleven is compared with the
 * fourteenth. Signal only, as the header says.
 */
function checkDigitAgrees(digits: string): boolean {
  const weights = [2, 7, 6, 5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  let sum = 0;
  for (let i = 0; i < 13; i += 1) sum += Number(digits[i]) * weights[i];
  return sum % 11 === Number(digits[13]);
}

/**
 * Read the date of birth out of an Egyptian national ID.
 *
 * The first digit is the century (2 for the nineteen-hundreds, 3 for the
 * two-thousands), the next six are the date, the next two the governorate.
 */
export function parseEgyptianNationalId(value: unknown, today: Date = new Date()): DerivedBirthDate | DerivationFailure {
  const digits = digitsOf(value);
  if (!digits) return { ok: false, reason: 'invalid_number' };

  const century = digits[0];
  if (century !== '2' && century !== '3') return { ok: false, reason: 'invalid_number' };
  const year = Number(`${century === '2' ? '19' : '20'}${digits.slice(1, 3)}`);
  const month = Number(digits.slice(3, 5));
  const day = Number(digits.slice(5, 7));

  if (!GOVERNORATE_CODES.has(digits.slice(7, 9))) return { ok: false, reason: 'invalid_number' };

  const birthDate = realDate(year, month, day);
  if (!birthDate) return { ok: false, reason: 'impossible_date' };

  // A date in the future cannot be a birth date, however well formed it looks.
  const asUtc = Date.parse(`${birthDate}T00:00:00Z`);
  const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  if (asUtc > todayUtc) return { ok: false, reason: 'impossible_date' };

  return { ok: true, birthDate, checkDigitHolds: checkDigitAgrees(digits) };
}

/**
 * Age in completed years, the same rule the registration form already uses: a
 * birthday that has not arrived yet this year does not count.
 */
export function ageInCompletedYears(birthDate: string, today: Date = new Date()): number | null {
  const dob = new Date(`${birthDate}T00:00:00Z`);
  if (Number.isNaN(dob.getTime())) return null;
  let age = today.getUTCFullYear() - dob.getUTCFullYear();
  const beforeBirthday =
    today.getUTCMonth() < dob.getUTCMonth() ||
    (today.getUTCMonth() === dob.getUTCMonth() && today.getUTCDate() < dob.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
}
