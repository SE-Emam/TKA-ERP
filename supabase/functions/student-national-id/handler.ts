// HTTP handler for writing a student's national ID, with its collaborators
// injected (finding A11, option A: the edge function is the trusted write path).
//
// The plaintext arrives here, is sealed and indexed with keys that exist only in
// the function environment, and only the ciphertext and the HMAC reach the
// database. Nothing logs the value; the response never repeats it.
//
// Two callers since 2026-12-20 (approved plan rev 7, section 4.2): an
// administrator, as before, and the student themselves for their own record
// once their application is approved. The student types fourteen digits and
// nothing else: the date of birth comes from the sealed application, opened
// server-side, rather than being asked again.
//
// A blocked number and a number already on another record both get the same
// neutral answer — the data was received and is being reviewed — so the family
// never learns which of the two happened (D9).

import { normalizeNationalId } from '../_shared/nationalId.ts';
import { ageInCompletedYears, parseEgyptianNationalId, type BirthDateProblem } from '../_shared/egyptianNationalId.ts';

export type Stage =
  | 'authenticate:failed'
  | 'authorise:denied'
  | 'payload:rejected'
  | 'blocked'
  | 'duplicate'
  | 'save:failed'
  | 'save:ok'
  | 'birth_date:derived'
  | 'birth_date:mismatch'
  | 'birth_date:out_of_band';

export interface Caller {
  id: string | null;
}

/** Who is writing: an administrator, or the student for their own record. */
export type WriterRole = 'admin' | 'self';

export interface SealedNationalId {
  ciphertext: Uint8Array;
  hmac: Uint8Array;
}

export interface WriteDeps {
  configured: boolean;
  authenticate: (req: Request) => Promise<Caller | null>;
  /** null means this caller may not write this student's national ID. */
  mayWrite: (caller: Caller, studentId: string) => Promise<WriterRole | null>;
  /** The date of birth on the approved application, or null when there is none. */
  applicationDateOfBirth: (studentId: string) => Promise<string | null>;
  /**
   * The age bands of the courses this student is registered in. Optional: when it
   * is absent the band check is skipped, so a caller that does not care about it
   * is not forced to provide one.
   */
  enrolledAgeBands?: (studentId: string) => Promise<AgeBand[]>;
  seal: (digits: string) => Promise<SealedNationalId>;
  /** True when the lookup index is on the active block list. */
  isBlocked: (hmac: Uint8Array) => Promise<boolean>;
  save: (row: {
    student_id: string;
    ciphertext: Uint8Array;
    hmac: Uint8Array;
    date_of_birth: string;
  }) => Promise<void>;
  log: (stage: Stage) => void;
}

export type Locale = 'ar' | 'en';

export const UNDER_REVIEW: Record<Locale, string> = {
  ar: 'تم استلام بيانات الطالب وهي قيد المراجعة. الأكاديمية هتتواصل معاك لو محتاجة أي حاجة.',
  en: "The student's details have been received and are under review. The academy will contact you if anything is needed.",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** What a family reads when the number itself cannot be read. No values in it. */
const BIRTH_DATE_PROBLEMS: Record<BirthDateProblem, Record<Locale, string>> = {
  invalid_number: {
    ar: 'الرقم القومي اللي اتكتب مش مظبوط. راجع الأربعتاشر رقم وجرب تاني.',
    en: 'The national ID entered is not valid. Check the fourteen digits and try again.',
  },
  impossible_date: {
    ar: 'الرقم القومي فيه تاريخ ميلاد مش ممكن. راجع الأرقام تاني.',
    en: 'The national ID carries a date of birth that cannot be right. Check the digits again.',
  },
};

/**
 * What a family reads when the number's date of birth is outside the band, and
 * the band cannot be put into words. It is the sentence this message was before
 * the age was named in it (owner decision 2026-12-22), kept so a family is never
 * shown an empty range.
 */
const OUT_OF_BAND_WITHOUT_AGES: Record<Locale, string> = {
  ar: 'تاريخ الميلاد اللي في الرقم القومي مش جوه الفئة العمرية للبرنامج المسجل فيه الطالب. كلّمنا على واتساب الأكاديمية وإحنا نساعدك.',
  en: 'The date of birth in the national ID is outside the age range of the programme this student is registered in. Message the academy on WhatsApp and we will help.',
};

/** What a family reads when the number was saved but disagrees with our record. */
const REVIEW_AFTER_SAVE: Record<Locale, string> = {
  ar: 'تم حفظ الرقم القومي، والأكاديمية هتراجع البيانات لأنه مش متطابق مع تاريخ الميلاد اللي عندنا.',
  en: 'The national ID was saved, and the academy will review it because it does not match the date of birth we already hold.',
};

/** One age band, as the course carries it. Null means that side is open. */
export interface AgeBand {
  minAge: number | null;
  maxAge: number | null;
}

/**
 * The bands as a family reads them: one per distinct band, in a stable order.
 * Two courses that accept the same ages are one range to a reader, so the
 * duplicate is dropped, and a band open on both sides says nothing and is left
 * out (a student inside it never reaches this message).
 */
function distinctBands(bands: AgeBand[]): AgeBand[] {
  const seen = new Set<string>();
  const kept: AgeBand[] = [];
  for (const band of bands) {
    if (band.minAge === null && band.maxAge === null) continue;
    const key = `${band.minAge ?? ''}..${band.maxAge ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(band);
  }
  return kept.sort(
    (a, b) =>
      (a.minAge ?? -1) - (b.minAge ?? -1) ||
      (a.maxAge ?? Number.MAX_SAFE_INTEGER) - (b.maxAge ?? Number.MAX_SAFE_INTEGER),
  );
}

/** One band in words: "من 8 لـ16 سنة", "من 16 سنة أو أكبر", "لحد 12 سنة". */
function bandInWords(band: AgeBand, locale: Locale): string {
  const { minAge, maxAge } = band;
  if (minAge !== null && maxAge !== null) {
    return locale === 'ar' ? `من ${minAge} لـ${maxAge} سنة` : `ages ${minAge} to ${maxAge}`;
  }
  if (minAge !== null) return locale === 'ar' ? `من ${minAge} سنة أو أكبر` : `ages ${minAge} and over`;
  if (maxAge !== null) return locale === 'ar' ? `لحد ${maxAge} سنة` : `ages ${maxAge} and under`;
  return '';
}

/**
 * The refusal, with the age the student's programme actually accepts named in
 * it, so a family can check the number themselves before trying again instead
 * of being sent to WhatsApp to guess (owner decision 2026-12-22).
 *
 * Only the band is named. The date of birth the number carries, the age computed
 * from it, and the number itself never appear here — they are the family's, and
 * the band is all they need to see that the number is not the student's.
 */
function outOfBandMessage(bands: AgeBand[], locale: Locale): string {
  const phrases = distinctBands(bands)
    .map((band) => bandInWords(band, locale))
    .filter((phrase) => phrase.length > 0);
  if (phrases.length === 0) return OUT_OF_BAND_WITHOUT_AGES[locale];
  const ages = phrases.join(locale === 'ar' ? ' أو ' : ' or ');
  if (locale === 'ar') {
    return phrases.length > 1
      ? `تاريخ الميلاد اللي في الرقم القومي مش جوه الفئة العمرية للبرامج المسجل فيها الطالب، والبرامج بتقبل ${ages}. كلّمنا على واتساب الأكاديمية وإحنا نساعدك.`
      : `تاريخ الميلاد اللي في الرقم القومي مش جوه الفئة العمرية للبرنامج المسجل فيه الطالب، والبرنامج بيقبل ${ages}. كلّمنا على واتساب الأكاديمية وإحنا نساعدك.`;
  }
  return phrases.length > 1
    ? `The date of birth in the national ID is outside the age range of the programmes this student is registered in, which accept ${ages}. Message the academy on WhatsApp and we will help.`
    : `The date of birth in the national ID is outside the age range of the programme this student is registered in, which accepts ${ages}. Message the academy on WhatsApp and we will help.`;
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function validDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function createStudentNationalIdHandler(deps: WriteDeps) {
  return async function handle(req: Request): Promise<Response> {
    const wantsEnglish =
      (req.headers.get('x-locale') ?? '').toLowerCase() === 'en' ||
      new URL(req.url).searchParams.get('locale') === 'en';
    const locale: Locale = wantsEnglish ? 'en' : 'ar';

    if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
    if (!deps.configured) return json({ error: 'writer is not configured' }, 503);

    let caller: Caller | null = null;
    try {
      caller = await deps.authenticate(req);
    } catch {
      caller = null;
    }
    if (!caller || !caller.id) {
      deps.log('authenticate:failed');
      return json({ error: 'missing or invalid session' }, 401);
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      deps.log('payload:rejected');
      return json({ error: 'invalid request' }, 400);
    }

    const record = body && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};

    const studentId = typeof record.student_id === 'string' ? record.student_id.trim() : '';
    const digits = normalizeNationalId(record.national_id);
    const bodyDate = typeof record.date_of_birth === 'string' ? record.date_of_birth.trim() : '';

    if (!UUID.test(studentId) || !digits) {
      deps.log('payload:rejected');
      return json({ error: 'invalid request' }, 400);
    }

    let role: WriterRole | null = null;
    try {
      role = await deps.mayWrite(caller, studentId);
    } catch {
      role = null;
    }
    if (!role) {
      deps.log('authorise:denied');
      return json({ error: 'not authorized to write a national id' }, 403);
    }

    // An administrator may type the date of birth; the student never does — it
    // comes from the application the academy already approved.
    // The number carries its holder's date of birth. Reading it is what lets a
    // student admitted without a public application finish this step at all.
    const derived = parseEgyptianNationalId(digits);
    if (!derived.ok) {
      deps.log('payload:rejected');
      return json({ error: derived.reason, message: BIRTH_DATE_PROBLEMS[derived.reason][locale] }, 400);
    }
    // What we already hold, and it wins for what is stored.
    let reference = '';
    if (role === 'admin') {
      if (bodyDate && !validDate(bodyDate)) {
        deps.log('payload:rejected');
        return json({ error: 'invalid request' }, 400);
      }
      reference = bodyDate;
    } else {
      try {
        reference = (await deps.applicationDateOfBirth(studentId)) ?? '';
      } catch {
        reference = '';
      }
    }

    const dateOfBirth = validDate(reference) ? reference : derived.birthDate;
    // A number whose date disagrees with the sealed application is saved with the
    // sealed date, and the family is told the academy will look at it. The academy
    // sees the fixed stage code in the function log, never the values.
    const reviewRequired = validDate(reference) && reference !== derived.birthDate;
    if (reviewRequired) deps.log('birth_date:mismatch');
    if (!validDate(reference)) deps.log('birth_date:derived');

    if (deps.enrolledAgeBands) {
      let bands: AgeBand[] = [];
      try {
        bands = await deps.enrolledAgeBands(studentId);
      } catch {
        bands = [];
      }
      const age = ageInCompletedYears(dateOfBirth);
      if (bands.length > 0) {
        const fits = age !== null && bands.some((band) =>
          (band.minAge === null || age >= band.minAge) && (band.maxAge === null || age <= band.maxAge),
        );
        if (!fits) {
          deps.log('birth_date:out_of_band');
          return json({ error: 'age_out_of_band', message: outOfBandMessage(bands, locale) }, 422);
        }
      }
    }

    let sealed: SealedNationalId;
    try {
      sealed = await deps.seal(digits);
    } catch {
      deps.log('save:failed');
      return json({ error: 'could not be stored' }, 500);
    }

    // A blocked number is refused neutrally, and the administrator is told
    // separately; the family is never told the child is blocked.
    let blocked = false;
    try {
      blocked = await deps.isBlocked(sealed.hmac);
    } catch {
      blocked = false;
    }
    if (blocked) {
      deps.log('blocked');
      return json({ error: 'under_review', message: UNDER_REVIEW[locale] }, 409);
    }

    try {
      await deps.save({
        student_id: studentId,
        ciphertext: sealed.ciphertext,
        hmac: sealed.hmac,
        date_of_birth: dateOfBirth,
      });
    } catch (error) {
      // A unique violation on the lookup index means another record already
      // holds this number. Same neutral answer as a block: the family is told
      // the data is under review, never that it is a duplicate (D9).
      const message = error instanceof Error ? error.message : String(error);
      if (/national_id_lookup_hmac|duplicate key/i.test(message)) {
        deps.log('duplicate');
        return json({ error: 'under_review', message: UNDER_REVIEW[locale] }, 409);
      }
      deps.log('save:failed');
      return json({ error: 'could not be stored' }, 500);
    }

    deps.log('save:ok');
    if (reviewRequired) return json({ status: 'saved', review: true, message: REVIEW_AFTER_SAVE[locale] }, 200);
    return json({ status: 'saved' }, 200);
  };
}
