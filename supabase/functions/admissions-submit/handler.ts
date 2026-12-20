// Request handling for admissions-submit, kept free of Deno APIs so the unit
// tests can drive the real validation and the real failure paths.
//
// Since 2026-12-20 the form is public (owner decision D5): a family submits
// without an account, so the function no longer requires a caller. What replaces
// the account as a control is the source: one hashed address per request, a
// per-source limit, and a duplicate key over the guardian phone, the date of
// birth and the normalised name, so a double tap cannot become two
// applications.
//
// Every response body is a code or a sentence a family can act on, never a
// value: no applicant field is echoed in an error, a log line or a message.

import {
  APPLICANT_FIELDS,
  OPTIONAL_APPLICANT_FIELDS,
  type ApplicantData,
  type ApplicantField,
} from '../_shared/applicantData.ts';

export type Locale = 'ar' | 'en';

export type StudyModeValue = 'online' | 'offline';
export type StudyPrivacyValue = 'group' | 'private';

export interface SubmitChoices {
  studyMode: StudyModeValue;
  studyPrivacy: StudyPrivacyValue;
}

export interface ValidationResult {
  ok: boolean;
  data?: ApplicantData;
  choices?: SubmitChoices;
  errors: string[];
}

const NAME_PATTERN = /^[A-Za-z][A-Za-z\s'.-]*$/;
// The Arabic name (owner decision 2026-12-20): Arabic letters, the space and the
// hyphen; at least two parts and at least five letters, so a single short word
// is refused. The page applies the same rule; this is the second gate.
const ARABIC_NAME_PATTERN = /^[\u0621-\u064A\s-]+$/;
const ARABIC_NAME_MIN_PARTS = 2;
const ARABIC_NAME_MIN_LENGTH = 5;
const PHONE_PATTERN = /^\+?\d{8,15}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const NATIONAL_ID_PATTERN = /^\d{14}$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function digits(value: string): string {
  return value.replace(/[^\d+]/g, '');
}

/** Whole years between a date of birth and today, measured as the form measures it. */
export function ageFromIso(iso: string, today: Date = new Date()): number | null {
  if (!ISO_DATE_PATTERN.test(iso)) return null;
  const dob = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(dob.getTime())) return null;
  let age = today.getUTCFullYear() - dob.getUTCFullYear();
  const beforeBirthday =
    today.getUTCMonth() < dob.getUTCMonth() ||
    (today.getUTCMonth() === dob.getUTCMonth() && today.getUTCDate() < dob.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
}

/**
 * The same fields the form asks for, validated again on the server.
 * A field the browser forgot to send is a refusal, not an empty string.
 *
 * The national ID is the one exception: it left the public form on 2026-12-20
 * and is entered after approval, so a payload without it is complete. A payload
 * that still carries one is validated as before, because older clients and
 * older applications exist.
 */
export function validateApplicant(payload: Record<string, unknown>): ValidationResult {
  const errors: string[] = [];
  const read = (field: ApplicantField) => text(payload[field]);

  const studentName = read('studentName');
  if (!studentName) errors.push('studentName.required');
  else if (!NAME_PATTERN.test(studentName)) errors.push('studentName.pattern');
  else if (studentName.length < 12) errors.push('studentName.length');

  const studentNameAr = read('studentNameAr');
  if (!studentNameAr) errors.push('studentNameAr.required');
  else if (!ARABIC_NAME_PATTERN.test(studentNameAr)) errors.push('studentNameAr.pattern');
  else if (studentNameAr.split(/[\s-]+/).filter(Boolean).length < ARABIC_NAME_MIN_PARTS) {
    errors.push('studentNameAr.parts');
  } else if (studentNameAr.replace(/\s/g, '').length < ARABIC_NAME_MIN_LENGTH) {
    errors.push('studentNameAr.length');
  }

  const dateOfBirth = read('dateOfBirth');
  if (!dateOfBirth) errors.push('dateOfBirth.required');
  else if (!ISO_DATE_PATTERN.test(dateOfBirth)) errors.push('dateOfBirth.pattern');
  else {
    const age = ageFromIso(dateOfBirth);
    if (age === null || age < 0 || age > 100) errors.push('dateOfBirth.range');
  }

  const country = read('country');
  if (!country) errors.push('country.required');
  else if (!/^[A-Z]{2}$/.test(country)) errors.push('country.pattern');

  for (const field of ['guardianPhone', 'whatsapp'] as const) {
    const value = digits(read(field));
    if (!value) errors.push(`${field}.required`);
    else if (!PHONE_PATTERN.test(value)) errors.push(`${field}.pattern`);
  }

  const address = read('address');
  if (!address) errors.push('address.required');
  else if (address.length < 8) errors.push('address.length');

  const email = read('email');
  if (!email) errors.push('email.required');
  else if (!EMAIL_PATTERN.test(email)) errors.push('email.pattern');

  // Optional since 2026-12-20: absent is complete, present must still be valid.
  const nationalId = read('nationalId').replace(/\D/g, '');
  if (nationalId && !NATIONAL_ID_PATTERN.test(nationalId)) errors.push('nationalId.pattern');

  const courseId = read('courseId');
  if (!courseId) errors.push('courseId.required');
  else if (!/^[0-9a-fA-F-]{36}$/.test(courseId)) errors.push('courseId.pattern');

  // The two enrollment choices. Absent means an older client: online and group,
  // which is what the form's own defaults send.
  const studyMode = text(payload.studyMode) || 'online';
  if (studyMode !== 'online' && studyMode !== 'offline') errors.push('studyMode.allowed');
  const studyPrivacy = text(payload.studyPrivacy) || 'group';
  if (studyPrivacy !== 'group' && studyPrivacy !== 'private') errors.push('studyPrivacy.allowed');

  if (errors.length > 0) return { ok: false, errors };

  const data: ApplicantData = {
    studentName,
    studentNameAr,
    dateOfBirth,
    country: country.toUpperCase(),
    guardianPhone: digits(read('guardianPhone')),
    whatsapp: digits(read('whatsapp')),
    address,
    email: email.toLowerCase(),
    courseId,
  };

  // An older client may still send one; it is sealed only when it is there.
  if (nationalId) data.nationalId = nationalId;

  // Belt and braces: nothing may be missing from the sealed payload.
  for (const field of APPLICANT_FIELDS) {
    if (!data[field]) return { ok: false, errors: [`${field}.required`] };
  }
  for (const field of OPTIONAL_APPLICANT_FIELDS) {
    if (data[field] !== undefined && !data[field]) {
      return { ok: false, errors: [`${field}.required`] };
    }
  }
  return {
    ok: true,
    data,
    choices: {
      studyMode: studyMode as StudyModeValue,
      studyPrivacy: studyPrivacy as StudyPrivacyValue,
    },
    errors: [],
  };
}

export const UNAVAILABLE_MESSAGE: Record<Locale, string> = {
  ar: 'خدمة تسجيل الطلبات مش متاحة دلوقتي، فمفيش أي بيانات اتسجلت. جرّب تاني بعد شوية، أو كلّمنا على واتساب الأكاديمية ونساعدك نكمل.',
  en: 'The application service is not available right now, so nothing was recorded. Please try again shortly, or contact the academy on WhatsApp and we will help you finish.',
};

export const CLOSED_MESSAGE: Record<Locale, string> = {
  ar: 'التسجيل مقفول حالياً، فمفيش أي طلب اتسجل. تقدر تكلمنا على واتساب الأكاديمية ونساعدك تعرف المواعيد لما يفتح.',
  en: 'Registration is closed right now, so no application was recorded. You can contact the academy on WhatsApp and we will tell you when it opens.',
};

export const OFFLINE_MESSAGE: Record<Locale, string> = {
  ar: 'التسجيل الأوفلاين مش متاح دلوقتي. تقدر تكمل بنظام الأونلاين، أو تكلمنا على واتساب الأكاديمية ونساعدك.',
  en: 'Offline registration is not available right now. You can continue with online study, or contact the academy on WhatsApp and we will help.',
};

export const THROTTLED_MESSAGE: Record<Locale, string> = {
  ar: 'وصلتنا محاولات كتير من نفس الاتصال في وقت قصير، فمفيش طلب اتسجل. استنى شوية وجرّب تاني، أو كلّمنا على واتساب الأكاديمية ونساعدك.',
  en: 'Too many attempts arrived from the same connection in a short time, so nothing was recorded. Please wait a little and try again, or contact the academy on WhatsApp and we will help.',
};

export const ALREADY_MESSAGE: Record<Locale, string> = {
  ar: 'الطلب ده وصلنا بالفعل وبيتراجع، فمش محتاج ترسله تاني. لو محتاج تعدّل حاجة، كلّمنا على واتساب الأكاديمية.',
  en: 'This application has already reached us and is being reviewed, so there is no need to send it again. If something needs correcting, message the academy on WhatsApp.',
};

export interface SubmitDeps {
  configured: boolean;
  /** Reads the database gate. 'unavailable' is treated as closed, never as open. */
  readGate: () => Promise<'open' | 'closed' | 'unavailable'>;
  /** The second gate: offline study is refused while this is false. */
  readOfflineOpen: () => Promise<boolean>;
  /** The selected course's band, or null when the course is unknown. */
  readCourseBand: (courseId: string) => Promise<{ minAge: number | null; maxAge: number | null } | null>;
  /** Resolves the caller, or null for a visitor with no account. */
  authenticate: (req: Request) => Promise<{ id: string } | null>;
  /** Per-source limit. 'unavailable' is treated as limited, never as open. */
  throttle: (req: Request) => Promise<'ok' | 'limited' | 'unavailable'>;
  /** HMAC over guardian phone, date of birth and normalised name. */
  duplicateKey: (data: ApplicantData) => Promise<Uint8Array>;
  submit: (args: {
    applicantUserId: string | null;
    data: ApplicantData;
    choices: SubmitChoices;
    duplicateKey: Uint8Array;
  }) => Promise<{ admissionId: string }>;
  logCode: (code: string) => void;
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

export function createAdmissionsSubmitHandler(deps: SubmitDeps) {
  return async function handle(req: Request): Promise<Response> {
    const wantsEnglish =
      (req.headers.get('x-locale') ?? '').toLowerCase() === 'en' ||
      new URL(req.url).searchParams.get('locale') === 'en';
    const locale: Locale = wantsEnglish ? 'en' : 'ar';

    if (req.method !== 'POST') {
      return json({ error: 'method_not_allowed' }, 405);
    }
    // Fail closed before anything else: no key, no write, no plaintext path.
    if (!deps.configured) {
      deps.logCode('config_missing');
      return json({ error: 'unavailable', message: UNAVAILABLE_MESSAGE[locale] }, 503);
    }

    // The caller is optional since 2026-12-20: the form is public. When there is
    // one, the application is recorded under their account; when there is not,
    // the row carries no account and the source limit stands in its place.
    let caller: { id: string } | null = null;
    try {
      caller = await deps.authenticate(req);
    } catch {
      caller = null;
    }

    // The gate is its own guard, independent of the key: a closed intake refuses
    // even when everything else is configured, and an unreadable gate refuses
    // too, so a broken read can never be mistaken for permission.
    let gate: 'open' | 'closed' | 'unavailable';
    try {
      gate = await deps.readGate();
    } catch {
      gate = 'unavailable';
    }
    if (gate !== 'open') {
      deps.logCode(gate === 'closed' ? 'gate_closed' : 'gate_unavailable');
      return json({ error: 'closed', message: CLOSED_MESSAGE[locale] }, 409);
    }

    let payload: Record<string, unknown>;
    try {
      payload = (await req.json()) as Record<string, unknown>;
    } catch {
      return json({ error: 'invalid_json' }, 400);
    }

    const validation = validateApplicant(payload);
    if (!validation.ok || !validation.data || !validation.choices) {
      return json({ error: 'invalid_fields', fields: validation.errors }, 422);
    }
    const { data, choices } = validation;

    // The second gate: offline is refused server-side until the owner opens it,
    // whatever the form showed. An unreadable flag counts as closed.
    if (choices.studyMode === 'offline') {
      let offlineOpen = false;
      try {
        offlineOpen = await deps.readOfflineOpen();
      } catch {
        offlineOpen = false;
      }
      if (!offlineOpen) {
        deps.logCode('offline_closed');
        return json({ error: 'offline_unavailable', message: OFFLINE_MESSAGE[locale] }, 409);
      }
    }

    // The age band is data, and it is checked here as well as in the page: a
    // direct call cannot write an application outside the programme's band.
    let band: { minAge: number | null; maxAge: number | null } | null = null;
    try {
      band = await deps.readCourseBand(data.courseId);
    } catch {
      band = null;
    }
    if (!band) {
      deps.logCode('course_unknown');
      return json({ error: 'invalid_fields', fields: ['courseId.unknown'] }, 422);
    }
    const age = ageFromIso(data.dateOfBirth);
    const belowMin = band.minAge !== null && age !== null && age < band.minAge;
    const aboveMax = band.maxAge !== null && age !== null && age > band.maxAge;
    if (age === null || belowMin || aboveMax) {
      deps.logCode('outside_band');
      return json({ error: 'outside_band', fields: ['dateOfBirth.band'] }, 422);
    }

    // The per-source limit. An unreadable counter is a refusal, not permission.
    let throttle: 'ok' | 'limited' | 'unavailable';
    try {
      throttle = await deps.throttle(req);
    } catch {
      throttle = 'unavailable';
    }
    if (throttle !== 'ok') {
      deps.logCode(throttle === 'limited' ? 'throttled' : 'throttle_unavailable');
      return json({ error: 'throttled', message: THROTTLED_MESSAGE[locale] }, 429);
    }

    try {
      const duplicateKey = await deps.duplicateKey(data);
      const { admissionId } = await deps.submit({
        applicantUserId: caller?.id ?? null,
        data,
        choices,
        duplicateKey,
      });
      return json({ admissionId }, 201);
    } catch (error) {
      // Only the failure class is logged. The message may carry a database
      // detail, so it never reaches the response or the log.
      const name = error instanceof Error ? error.name : 'unknown';
      if (name === 'DuplicateApplication') {
        deps.logCode('duplicate_application');
        return json({ error: 'already_received', message: ALREADY_MESSAGE[locale] }, 409);
      }
      deps.logCode(`submit_failed:${name}`);
      return json({ error: 'unavailable', message: UNAVAILABLE_MESSAGE[locale] }, 503);
    }
  };
}
