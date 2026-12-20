// Request handling for admissions-submit, kept free of Deno APIs so the unit
// tests can drive the real validation and the real failure paths.
//
// Every response body is a code, never a value: no applicant field is echoed in
// an error, a log line or a message. The one Arabic/English sentence a family
// sees on failure points them at WhatsApp.

import {
  APPLICANT_FIELDS,
  OPTIONAL_APPLICANT_FIELDS,
  type ApplicantData,
  type ApplicantField,
} from '../_shared/applicantData.ts';

export type Locale = 'ar' | 'en';

export interface ValidationResult {
  ok: boolean;
  data?: ApplicantData;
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
    const parsed = new Date(`${dateOfBirth}T00:00:00Z`);
    const age = (Date.now() - parsed.getTime()) / (365.25 * 24 * 3600 * 1000);
    if (Number.isNaN(parsed.getTime()) || age < 0 || age > 100) errors.push('dateOfBirth.range');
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
  return { ok: true, data, errors: [] };
}

export const UNAVAILABLE_MESSAGE: Record<Locale, string> = {
  ar: 'خدمة تسجيل الطلبات مش متاحة دلوقتي، فمفيش أي بيانات اتسجلت. جرّب تاني بعد شوية، أو كلّمنا على واتساب الأكاديمية ونساعدك نكمل.',
  en: 'The application service is not available right now, so nothing was recorded. Please try again shortly, or contact the academy on WhatsApp and we will help you finish.',
};

export const CLOSED_MESSAGE: Record<Locale, string> = {
  ar: 'التسجيل مقفول حالياً، فمفيش أي طلب اتسجل. تقدر تكلمنا على واتساب الأكاديمية ونساعدك تعرف المواعيد لما يفتح.',
  en: 'Registration is closed right now, so no application was recorded. You can contact the academy on WhatsApp and we will tell you when it opens.',
};

export interface SubmitDeps {
  configured: boolean;
  /** Reads the database gate. 'unavailable' is treated as closed, never as open. */
  readGate: () => Promise<'open' | 'closed' | 'unavailable'>;
  authenticate: (req: Request) => Promise<{ id: string } | null>;
  submit: (args: {
    applicantUserId: string;
    data: ApplicantData;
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

    const caller = await deps.authenticate(req);
    if (!caller) return json({ error: 'unauthorised' }, 401);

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
    if (!validation.ok || !validation.data) {
      return json({ error: 'invalid_fields', fields: validation.errors }, 422);
    }

    try {
      const { admissionId } = await deps.submit({
        applicantUserId: caller.id,
        data: validation.data,
      });
      return json({ admissionId }, 201);
    } catch (error) {
      // Only the failure class is logged. The message may carry a database
      // detail, so it never reaches the response or the log.
      const name = error instanceof Error ? error.name : 'unknown';
      deps.logCode(`submit_failed:${name}`);
      return json({ error: 'unavailable', message: UNAVAILABLE_MESSAGE[locale] }, 503);
    }
  };
}
