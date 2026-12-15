// HTTP handler for writing a student's national ID, with its collaborators
// injected (finding A11, option A: the edge function is the trusted write path).
//
// The plaintext arrives here, is sealed and indexed with keys that exist only in
// the function environment, and only the ciphertext and the HMAC reach the
// database. Nothing logs the value; the response never repeats it.
//
// Authorisation is the narrowest available: an administrator. Which wider staff
// role may write a national ID is one of the decisions listed in the patch note;
// widening it is a one-line change in index.ts once that is decided.

import { normalizeNationalId } from '../_shared/nationalId.ts';

export type Stage =
  | 'authenticate:failed'
  | 'authorise:denied'
  | 'payload:rejected'
  | 'save:failed'
  | 'save:ok';

export interface Caller {
  id: string | null;
}

export interface SealedNationalId {
  ciphertext: Uint8Array;
  hmac: Uint8Array;
}

export interface WriteDeps {
  configured: boolean;
  authenticate: (req: Request) => Promise<Caller | null>;
  authorise: (caller: Caller) => Promise<boolean>;
  seal: (digits: string) => Promise<SealedNationalId>;
  save: (row: {
    student_id: string;
    ciphertext: Uint8Array;
    hmac: Uint8Array;
    date_of_birth: string;
  }) => Promise<void>;
  log: (stage: Stage) => void;
}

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

    let permitted = false;
    try {
      permitted = await deps.authorise(caller);
    } catch {
      permitted = false;
    }
    if (!permitted) {
      deps.log('authorise:denied');
      return json({ error: 'not authorized to write a national id' }, 403);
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
    const dateOfBirth = typeof record.date_of_birth === 'string' ? record.date_of_birth.trim() : '';

    if (!UUID.test(studentId) || !digits || !validDate(dateOfBirth)) {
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

    try {
      await deps.save({
        student_id: studentId,
        ciphertext: sealed.ciphertext,
        hmac: sealed.hmac,
        date_of_birth: dateOfBirth,
      });
    } catch {
      deps.log('save:failed');
      return json({ error: 'could not be stored' }, 502);
    }

    deps.log('save:ok');
    return json({ ok: true }, 200);
  };
}
