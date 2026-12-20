import assert from 'node:assert/strict';
import {
  READ_MESSAGES,
  createAdmissionsReadHandler,
  type AdmissionRow,
  type ReadDeps,
} from '../../supabase/functions/admissions-read/handler.ts';
import {
  applicantAad,
  decodeApplicantKey,
  openApplicantData,
  sealApplicantData,
  type ApplicantData,
} from '../../supabase/functions/_shared/applicantData.ts';

const KEY = decodeApplicantKey('c'.repeat(64));
const OTHER_KEY = decodeApplicantKey('d'.repeat(64));

const applicant: ApplicantData = {
  studentName: 'Ahmed Mohamed Hassan',
  studentNameAr: 'أحمد محمد حسن',
  dateOfBirth: '2012-05-04',
  country: 'EG',
  guardianPhone: '+201091616307',
  whatsapp: '01091616307',
  address: '10 El Gaish Street, Zagazig',
  email: 'guardian@example.com',
  nationalId: '29901011234567',
  courseId: '11111111-1111-4111-8111-111111111111',
};

const rowBase = {
  id: '33333333-3333-4333-8333-333333333333',
  kind: 'student_course',
  courseId: applicant.courseId,
  applicantUserId: 'user-1',
  status: 'pending',
  createdAt: '2026-12-16T09:00:00.000Z',
  keyVersion: 1,
};

const sealedRow = async (): Promise<AdmissionRow> => ({
  ...rowBase,
  sealed: await sealApplicantData(
    applicant,
    KEY,
    1,
    applicantAad({
      id: rowBase.id,
      applicantUserId: rowBase.applicantUserId,
      kind: rowBase.kind,
      courseId: rowBase.courseId,
    }),
  ),
});

let pass = 0;
const ok = (label: string) => { pass += 1; console.log('PASS', label); };

async function harness(overrides: Partial<ReadDeps> = {}) {
  const logged: string[] = [];
  const audited: { actorId: string; admissionId: string; keyVersion: number }[] = [];
  const row = await sealedRow();
  const handle = createAdmissionsReadHandler({
    configured: true,
    authenticate: async () => ({ id: 'admin-1', token: 'token' }),
    authorise: async () => true,
    loadRow: async () => row,
    open: async (r) =>
      openApplicantData(
        r.sealed,
        KEY,
        applicantAad({ id: r.id, applicantUserId: r.applicantUserId, kind: r.kind, courseId: r.courseId }),
      ),
    audit: async (entry) => { audited.push(entry); },
    logCode: (code) => logged.push(code),
    ...overrides,
  });
  return { handle, logged, audited, row };
}

const post = (body: unknown, url = 'https://fn.test/admissions-read') =>
  new Request(url, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });

// 1. round trip: what the family typed is what the admin sees
{
  const { handle, audited } = await harness();
  const res = await handle(post({ admissionId: rowBase.id }));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.admission.applicant, applicant);
  assert.equal(body.admission.id, rowBase.id);
  assert.equal(body.admission.keyVersion, 1);
  assert.deepEqual(audited, [{ actorId: 'admin-1', admissionId: rowBase.id, keyVersion: 1 }]);
  ok('admin decrypt equals the sealed input, and the view is audited once');
}

// 2. a non-admin is refused before anything is read
{
  let opened = 0;
  const { handle, audited } = await harness({
    authorise: async () => false,
    open: async (r) => {
      opened += 1;
      return openApplicantData(r.sealed, KEY, applicantAad({ id: r.id, applicantUserId: r.applicantUserId, kind: r.kind, courseId: r.courseId }));
    },
  });
  const res = await handle(post({ admissionId: rowBase.id }));
  assert.equal(res.status, 403);
  const body = await res.json();
  assert.equal(body.message, READ_MESSAGES.forbidden.ar);
  assert.equal(opened, 0, 'no decryption for a non-admin');
  assert.equal(audited.length, 0);
  ok('a non-admin cannot decrypt and nothing is read');
}

// 3. anonymous
{
  const { handle } = await harness({ authenticate: async () => null });
  const res = await handle(post({ admissionId: rowBase.id }));
  assert.equal(res.status, 401);
  ok('an anonymous caller is refused');
}

// 4. unknown application
{
  const { handle } = await harness({ loadRow: async () => null });
  const res = await handle(post({ admissionId: '44444444-4444-4444-8444-444444444444' }));
  assert.equal(res.status, 404);
  ok('an unknown application is a 404');
}

// 5. a row with no sealed data
{
  const row = await sealedRow();
  const { handle } = await harness({ loadRow: async () => ({ ...row, sealed: new Uint8Array() }) });
  const res = await handle(post({ admissionId: rowBase.id }));
  assert.equal(res.status, 409);
  const body = await res.json();
  assert.equal(body.message, READ_MESSAGES.noData.ar);
  ok('an application without sealed data returns no applicant');
}

// 6. decryption failure (wrong key) leaks nothing
{
  const { handle, logged, audited } = await harness({
    open: async (r) =>
      openApplicantData(
        r.sealed,
        OTHER_KEY,
        applicantAad({ id: r.id, applicantUserId: r.applicantUserId, kind: r.kind, courseId: r.courseId }),
      ),
  });
  const res = await handle(post({ admissionId: rowBase.id }));
  assert.equal(res.status, 503);
  const text = await res.text();
  assert.equal(text.includes(applicant.studentName), false);
  assert.equal(text.includes(applicant.nationalId), false);
  assert.equal(audited.length, 0);
  assert.deepEqual(logged, ['decrypt_failed:OperationError']);
  ok('a wrong key refuses, returns no applicant and logs only the failure class');
}

// 7. no data without a recorded view
{
  const { handle, logged } = await harness({ audit: async () => { throw new Error('audit down'); } });
  const res = await handle(post({ admissionId: rowBase.id }));
  assert.equal(res.status, 503);
  const text = await res.text();
  assert.equal(text.includes(applicant.nationalId), false);
  assert.deepEqual(logged, ['audit_failed']);
  ok('if the audit write fails, the data is withheld');
}

// 8. input guards
{
  const { handle } = await harness();
  assert.equal((await handle(new Request('https://fn.test/admissions-read', { method: 'GET' }))).status, 405);
  assert.equal((await handle(post({ admissionId: 'not-a-uuid' }))).status, 400);
  assert.equal((await handle(new Request('https://fn.test/admissions-read', { method: 'POST', body: 'x' }))).status, 400);
  ok('method and identifier guards hold');
}

// 9. configuration failure is a refusal, not a bypass
{
  const { handle, logged } = await harness({ configured: false });
  const res = await handle(post({ admissionId: rowBase.id }));
  assert.equal(res.status, 503);
  assert.deepEqual(logged, ['config_missing']);
  ok('an unconfigured function refuses');
}

// 10. the English page gets English refusals
{
  const { handle } = await harness({ authorise: async () => false });
  const res = await handle(post({ admissionId: rowBase.id }, 'https://fn.test/admissions-read?locale=en'));
  const body = await res.json();
  assert.equal(body.message, READ_MESSAGES.forbidden.en);
  ok('refusals are bilingual');
}

console.log(`${pass} admissions-read cases PASSED`);
