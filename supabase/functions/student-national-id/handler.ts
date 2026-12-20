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

export type Stage =
  | 'authenticate:failed'
  | 'authorise:denied'
  | 'payload:rejected'
  | 'blocked'
  | 'duplicate'
  | 'save:failed'
  | 'save:ok';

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
    let dateOfBirth = '';
    if (role === 'admin') {
      dateOfBirth = bodyDate;
    } else {
      try {
        dateOfBirth = (await deps.applicationDateOfBirth(studentId)) ?? '';
      } catch {
        dateOfBirth = '';
      }
    }
    if (!validDate(dateOfBirth)) {
      deps.log('payload:rejected');
      return json({ error: 'invalid request' }, 400);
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
    return json({ status: 'saved' }, 200);
  };
}
