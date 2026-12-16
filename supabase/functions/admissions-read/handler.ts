// Request handling for admissions-read: the only way an administrator sees an
// applicant's details. Kept free of Deno APIs so the unit tests can drive the
// real authorisation, decryption and audit paths.
//
// Order matters and is deliberate: configuration, caller, role, row, decrypt,
// audit, and only then the data. If the audit write fails, no data is returned:
// an unlogged view is not allowed.

import type { ApplicantData } from '../_shared/applicantData.ts';

export type Locale = 'ar' | 'en';

export const READ_MESSAGES = {
  unavailable: {
    ar: 'خدمة عرض بيانات الطلبات مش متاحة دلوقتي، فمفيش بيانات اتعرضت.',
    en: 'The applicant details service is not available right now, so no data was shown.',
  },
  forbidden: {
    ar: 'عرض بيانات مقدم الطلب متاح لمدير الأكاديمية فقط.',
    en: 'Applicant details are available to the academy administrator only.',
  },
  notFound: {
    ar: 'الطلب غير موجود.',
    en: 'That application does not exist.',
  },
  noData: {
    ar: 'الطلب ده متسجلش فيه بيانات مقدم الطلب المشفّرة.',
    en: 'This application carries no sealed applicant data.',
  },
} as const;

export interface AdmissionRow {
  id: string;
  kind: string;
  courseId: string;
  applicantUserId: string;
  status: string;
  createdAt: string;
  keyVersion: number;
  sealed: Uint8Array;
}

export interface Caller {
  id: string;
  token: string;
}

export interface ReadDeps {
  configured: boolean;
  authenticate: (req: Request) => Promise<Caller | null>;
  authorise: (caller: Caller) => Promise<boolean>;
  loadRow: (admissionId: string) => Promise<AdmissionRow | null>;
  open: (row: AdmissionRow) => Promise<ApplicantData>;
  audit: (entry: { actorId: string; admissionId: string; keyVersion: number }) => Promise<void>;
  logCode: (code: string) => void;
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

const UUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export function createAdmissionsReadHandler(deps: ReadDeps) {
  return async function handle(req: Request): Promise<Response> {
    const wantsEnglish =
      (req.headers.get('x-locale') ?? '').toLowerCase() === 'en' ||
      new URL(req.url).searchParams.get('locale') === 'en';
    const locale: Locale = wantsEnglish ? 'en' : 'ar';

    if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
    if (!deps.configured) {
      deps.logCode('config_missing');
      return json({ error: 'unavailable', message: READ_MESSAGES.unavailable[locale] }, 503);
    }

    const caller = await deps.authenticate(req);
    if (!caller) return json({ error: 'unauthorised' }, 401);

    let allowed = false;
    try {
      allowed = await deps.authorise(caller);
    } catch {
      allowed = false;
    }
    if (!allowed) {
      deps.logCode('not_admin');
      return json({ error: 'forbidden', message: READ_MESSAGES.forbidden[locale] }, 403);
    }

    let admissionId = '';
    try {
      const body = (await req.json()) as { admissionId?: unknown };
      admissionId = typeof body.admissionId === 'string' ? body.admissionId.trim() : '';
    } catch {
      return json({ error: 'invalid_json' }, 400);
    }
    if (!UUID.test(admissionId)) return json({ error: 'invalid_admission_id' }, 400);

    const row = await deps.loadRow(admissionId);
    if (!row) return json({ error: 'not_found', message: READ_MESSAGES.notFound[locale] }, 404);
    if (!row.sealed || row.sealed.length === 0) {
      return json({ error: 'no_sealed_data', message: READ_MESSAGES.noData[locale] }, 409);
    }

    let applicant: ApplicantData;
    try {
      applicant = await deps.open(row);
    } catch (error) {
      const name = error instanceof Error ? error.name : 'unknown';
      deps.logCode(`decrypt_failed:${name}`);
      return json({ error: 'unavailable', message: READ_MESSAGES.unavailable[locale] }, 503);
    }

    // No data without a recorded view.
    try {
      await deps.audit({ actorId: caller.id, admissionId: row.id, keyVersion: row.keyVersion });
    } catch {
      deps.logCode('audit_failed');
      return json({ error: 'unavailable', message: READ_MESSAGES.unavailable[locale] }, 503);
    }

    return json(
      {
        admission: {
          id: row.id,
          kind: row.kind,
          courseId: row.courseId,
          status: row.status,
          createdAt: row.createdAt,
          keyVersion: row.keyVersion,
          applicant,
        },
      },
      200,
    );
  };
}
