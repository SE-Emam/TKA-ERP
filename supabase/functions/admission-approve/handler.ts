// Request handling for admission-approve, kept free of Deno APIs so the unit
// tests can drive the real paths.
//
// Approval is one action (owner decision D6, 2026-12-20): find the applicant's
// account, invite it when it does not exist yet, then approve, bind, grant the
// student role and enrol in one database transaction. The function is the only
// place that can read the applicant's email, because the email lives in the
// sealed blob and the key is in this function's environment.
//
// Responses carry a code and, for the operator, a sentence; never an applicant
// value and never a database message.

export type Locale = 'ar' | 'en';

export interface AdmissionRow {
  id: string;
  status: string;
  applicantUserId: string | null;
  kind: string;
  courseId: string | null;
  keyVersion: number;
  sealed: Uint8Array;
}

export interface ApproveDeps {
  configured: boolean;
  /** The operator: their id and the token the database call must carry. */
  authenticate: (req: Request) => Promise<{ id: string; token: string } | null>;
  readAdmission: (admissionId: string) => Promise<AdmissionRow | null>;
  /** Opens the sealed applicant blob and returns the email only. */
  applicantEmail: (row: AdmissionRow) => Promise<string | null>;
  findUserByEmail: (email: string) => Promise<string | null>;
  invite: (email: string) => Promise<{ userId: string } | null>;
  approve: (args: {
    admissionId: string;
    groupId: string;
    studentUserId: string | null;
    token: string;
  }) => Promise<{ enrollmentId: string }>;
  logCode: (code: string) => void;
}

export const APPROVE_FAILED: Record<Locale, string> = {
  ar: 'تعذّر اعتماد الطلب. راجع المجموعة المختارة وحاول مرة أخرى؛ لم يُسجَّل أي تغيير.',
  en: 'The application could not be approved. Check the selected group and try again; nothing was changed.',
};

export const GROUP_CONFLICT: Record<Locale, string> = {
  ar: 'الطالب مسكَّن بالفعل في مجموعة أخرى، أو المجموعة لا تنتمي لكورس الطلب. اختر مجموعة مختلفة.',
  en: 'The student is already in another group, or the group does not belong to the application’s course. Choose a different group.',
};

export const NOT_PENDING: Record<Locale, string> = {
  ar: 'الطلب لم يعد في انتظار المراجعة، فلم يُعتمد.',
  en: 'This application is no longer pending, so it was not approved.',
};

const UUID = /^[0-9a-fA-F-]{36}$/;

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

export function createAdmissionApproveHandler(deps: ApproveDeps) {
  return async function handle(req: Request): Promise<Response> {
    const wantsEnglish =
      (req.headers.get('x-locale') ?? '').toLowerCase() === 'en' ||
      new URL(req.url).searchParams.get('locale') === 'en';
    const locale: Locale = wantsEnglish ? 'en' : 'ar';

    if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
    if (!deps.configured) {
      deps.logCode('config_missing');
      return json({ error: 'unavailable', message: APPROVE_FAILED[locale] }, 503);
    }

    let caller: { id: string; token: string } | null = null;
    try {
      caller = await deps.authenticate(req);
    } catch {
      caller = null;
    }
    if (!caller) return json({ error: 'unauthorised' }, 401);

    let body: { admissionId?: unknown; groupId?: unknown };
    try {
      body = (await req.json()) as { admissionId?: unknown; groupId?: unknown };
    } catch {
      return json({ error: 'invalid_json' }, 400);
    }
    const admissionId = typeof body.admissionId === 'string' ? body.admissionId.trim() : '';
    const groupId = typeof body.groupId === 'string' ? body.groupId.trim() : '';
    if (!UUID.test(admissionId) || !UUID.test(groupId)) {
      return json({ error: 'invalid_fields' }, 400);
    }

    const admission = await deps.readAdmission(admissionId);
    if (!admission) return json({ error: 'not_found' }, 404);
    if (admission.status !== 'pending') {
      return json({ error: 'not_pending', message: NOT_PENDING[locale] }, 409);
    }

    // The account: the application's own when it has one, otherwise the invited
    // one. The invite is sent once; an existing account is reused, never
    // duplicated.
    let studentUserId = admission.applicantUserId;
    if (!studentUserId) {
      let email: string | null = null;
      try {
        email = await deps.applicantEmail(admission);
      } catch {
        email = null;
      }
      if (!email) {
        deps.logCode('applicant_email_unreadable');
        return json({ error: 'unavailable', message: APPROVE_FAILED[locale] }, 503);
      }

      studentUserId = await deps.findUserByEmail(email);
      if (!studentUserId) {
        const invited = await deps.invite(email);
        if (!invited) {
          deps.logCode('invite_failed');
          return json({ error: 'invite_failed', message: APPROVE_FAILED[locale] }, 502);
        }
        studentUserId = invited.userId;
      }
    }

    try {
      const { enrollmentId } = await deps.approve({
        admissionId,
        groupId,
        studentUserId,
        token: caller.token,
      });
      return json({ enrollmentId }, 200);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/not authorized/i.test(message)) {
        deps.logCode('not_authorized');
        return json({ error: 'not_authorized' }, 403);
      }
      if (/student_already_in_group|course_mismatch|admission_account_conflict/i.test(message)) {
        deps.logCode('group_conflict');
        return json({ error: 'group_conflict', message: GROUP_CONFLICT[locale] }, 409);
      }
      if (/admission not pending/i.test(message)) {
        deps.logCode('not_pending');
        return json({ error: 'not_pending', message: NOT_PENDING[locale] }, 409);
      }
      deps.logCode('approve_failed');
      return json({ error: 'unavailable', message: APPROVE_FAILED[locale] }, 503);
    }
  };
}
