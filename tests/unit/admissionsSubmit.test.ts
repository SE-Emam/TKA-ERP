import assert from 'node:assert/strict';
import {
  ALREADY_MESSAGE,
  CLOSED_MESSAGE,
  OFFLINE_MESSAGE,
  THROTTLED_MESSAGE,
  UNAVAILABLE_MESSAGE,
  ageFromIso,
  createAdmissionsSubmitHandler,
  validateApplicant,
} from '../../supabase/functions/admissions-submit/handler.ts';
import { containsPlaintextPii, type ApplicantData } from '../../supabase/functions/_shared/applicantData.ts';

const GOOD = {
  studentName: 'Ahmed Mohamed Hassan',
  studentNameAr: 'أحمد محمد حسن',
  dateOfBirth: '2012-05-04',
  country: 'EG',
  guardianPhone: '+20 109 161 6307',
  whatsapp: '01091616307',
  address: '10 El Gaish Street, Zagazig',
  email: 'Guardian@Example.com',
  courseId: '11111111-1111-4111-8111-111111111111',
};

const expected: ApplicantData = {
  studentName: 'Ahmed Mohamed Hassan',
  studentNameAr: 'أحمد محمد حسن',
  dateOfBirth: '2012-05-04',
  country: 'EG',
  guardianPhone: '+201091616307',
  whatsapp: '01091616307',
  address: '10 El Gaish Street, Zagazig',
  email: 'guardian@example.com',
  courseId: '11111111-1111-4111-8111-111111111111',
};

let pass = 0;
const ok = (label: string) => { pass += 1; console.log('PASS', label); };

function harness(overrides: Partial<Parameters<typeof createAdmissionsSubmitHandler>[0]> = {}) {
  const logged: string[] = [];
  const submitted: {
    applicantUserId: string | null;
    data: ApplicantData;
    choices: { studyMode: string; studyPrivacy: string };
    duplicateKey: Uint8Array;
  }[] = [];
  const handle = createAdmissionsSubmitHandler({
    configured: true,
    readGate: async () => 'open' as const,
    readOfflineOpen: async () => false,
    readCourseBand: async () => ({ minAge: 8, maxAge: 18 }),
    authenticate: async () => ({ id: 'user-1' }),
    throttle: async () => 'ok' as const,
    duplicateKey: async () => new Uint8Array(32).fill(7),
    submit: async (args) => { submitted.push(args); return { admissionId: 'adm-1' }; },
    logCode: (code) => logged.push(code),
    ...overrides,
  });
  return { handle, logged, submitted };
}

const post = (body: unknown, url = 'https://fn.test/admissions-submit') =>
  new Request(url, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });

// 1. happy path
{
  const { handle, submitted } = harness();
  const res = await handle(post(GOOD));
  assert.equal(res.status, 201);
  assert.equal(submitted.length, 1);
  assert.deepEqual(submitted[0].data, expected);
  assert.equal(submitted[0].applicantUserId, 'user-1');
  ok('valid submission is accepted and every field is normalised for sealing');
}

// 2. fail closed when the key is missing
{
  const { handle, submitted, logged } = harness({ configured: false });
  const res = await handle(post(GOOD));
  assert.equal(res.status, 503);
  const body = await res.json();
  assert.equal(body.message, UNAVAILABLE_MESSAGE.ar);
  assert.equal(submitted.length, 0, 'nothing may be written without a key');
  assert.deepEqual(logged, ['config_missing']);
  assert.equal(containsPlaintextPii(JSON.stringify(body), expected), false);
  ok('missing key refuses with the WhatsApp message and writes nothing');
}

// 3. no account: the form is public (owner decision 2026-12-20)
{
  const { handle, submitted } = harness({ authenticate: async () => null });
  const res = await handle(post(GOOD));
  assert.equal(res.status, 201);
  assert.equal(submitted.length, 1);
  assert.equal(submitted[0].applicantUserId, null, 'a public application carries no account');
  ok('an anonymous visitor submits without an account and the row carries none');
}

// 3b. a signed-in visitor is still recorded under their account
{
  const { handle, submitted } = harness();
  const res = await handle(post(GOOD));
  assert.equal(res.status, 201);
  assert.equal(submitted[0].applicantUserId, 'user-1');
  ok('a signed-in visitor is recorded under their own account');
}

// 4. every field is required
{
  const { handle, submitted } = harness();
  const res = await handle(post({}));
  assert.equal(res.status, 422);
  const body = await res.json();
  assert.equal(body.error, 'invalid_fields');
  for (const field of ['studentName', 'studentNameAr', 'dateOfBirth', 'country', 'guardianPhone', 'whatsapp', 'address', 'email', 'courseId']) {
    assert.ok(body.fields.includes(`${field}.required`), `${field} must be required`);
  }
  assert.equal(submitted.length, 0);
  ok('a missing field is a refusal, not an empty string');
}

// 5. a rejected value never echoes back
{
  const { handle } = harness();
  const bad = { ...GOOD, nationalId: '123', email: 'nope' };
  const res = await handle(post(bad));
  assert.equal(res.status, 422);
  const text = await res.text();
  assert.equal(text.includes('123'), false);
  assert.equal(text.includes('nope'), false);
  assert.ok(text.includes('nationalId.pattern'));
  ok('invalid values are reported as codes, never echoed');
}

// 6. a database refusal fails closed and leaks nothing
{
  const { handle, logged } = harness({
    submit: async () => { const e = new Error('duplicate key value violates unique constraint "admissions_pkey"'); e.name = 'InsertRefused'; throw e; },
  });
  const res = await handle(post(GOOD));
  assert.equal(res.status, 503);
  const body = await res.json();
  assert.equal(body.message, UNAVAILABLE_MESSAGE.ar);
  assert.equal(containsPlaintextPii(JSON.stringify(body), expected), false);
  assert.deepEqual(logged, ['submit_failed:InsertRefused']);
  assert.equal(containsPlaintextPii(logged.join(' '), expected), false);
  ok('a refused write returns the WhatsApp message and logs only the failure class');
}

// 7. English locale
{
  const { handle } = harness({ configured: false });
  const res = await handle(post(GOOD, 'https://fn.test/admissions-submit?locale=en'));
  const body = await res.json();
  assert.equal(body.message, UNAVAILABLE_MESSAGE.en);
  ok('the English page gets the English message');
}

// 8. method and body guards
{
  const { handle } = harness();
  const res = await handle(new Request('https://fn.test/admissions-submit', { method: 'GET' }));
  assert.equal(res.status, 405);
  const bad = await handle(new Request('https://fn.test/admissions-submit', { method: 'POST', body: 'not json' }));
  assert.equal(bad.status, 400);
  ok('GET is refused and a malformed body is a 400');
}

// 9. the validator itself keeps the owner's rules
{
  assert.equal(validateApplicant(GOOD).ok, true);
  assert.equal(validateApplicant({ ...GOOD, studentName: 'Ahmed' }).errors.includes('studentName.length'), true);
  assert.equal(validateApplicant({ ...GOOD, studentName: 'أحمد محمد حسن' }).errors.includes('studentName.pattern'), true);
  assert.equal(validateApplicant({ ...GOOD, guardianPhone: '123' }).errors.includes('guardianPhone.pattern'), true);
  assert.equal(validateApplicant({ ...GOOD, nationalId: '2990101123456' }).errors.includes('nationalId.pattern'), true);
  assert.equal(validateApplicant({ ...GOOD, studentNameAr: 'أحمد' }).errors.includes('studentNameAr.parts'), true);
  assert.equal(validateApplicant({ ...GOOD, studentNameAr: 'Ahmed Mohamed' }).errors.includes('studentNameAr.pattern'), true);
  assert.equal(validateApplicant({ ...GOOD, studentNameAr: '' }).errors.includes('studentNameAr.required'), true);
  // The national ID left the public form on 2026-12-20: absent is complete.
  assert.equal(validateApplicant(GOOD).ok, true);
  assert.equal(validateApplicant({ ...GOOD, nationalId: '' }).ok, true);
  assert.equal(validateApplicant({ ...GOOD, dateOfBirth: '2035-01-01' }).errors.includes('dateOfBirth.range'), true);
  ok('the server re-applies the owner field rules, and accepts an application with no national ID');
}

// 10. the gate is its own guard: closed refuses even when fully configured
{
  const { handle, submitted, logged } = harness({ readGate: async () => 'closed' as const });
  const res = await handle(post(GOOD));
  assert.equal(res.status, 409);
  const body = await res.json();
  assert.equal(body.error, 'closed');
  assert.equal(body.message, CLOSED_MESSAGE.ar);
  assert.equal(submitted.length, 0, 'a closed gate must not reach the write');
  assert.deepEqual(logged, ['gate_closed']);
  assert.equal(containsPlaintextPii(JSON.stringify(body), expected), false);
  ok('closed gate rejects a direct call, with the closed message and no write');
}

// 11. an unreadable gate is a refusal, not permission
{
  const { handle, submitted, logged } = harness({ readGate: async () => { throw new Error('rpc down'); } });
  const res = await handle(post(GOOD));
  assert.equal(res.status, 409);
  assert.equal(submitted.length, 0);
  assert.deepEqual(logged, ['gate_unavailable']);
  ok('a gate that cannot be read refuses the submission');
}

// 12. the two guards are independent, in both directions
{
  const keyMissing = harness({ configured: false, readGate: async () => 'open' as const });
  const r1 = await keyMissing.handle(post(GOOD));
  assert.equal(r1.status, 503);
  assert.equal(keyMissing.submitted.length, 0);

  const gateClosed = harness({ configured: true, readGate: async () => 'closed' as const });
  const r2 = await gateClosed.handle(post(GOOD));
  assert.equal(r2.status, 409);
  assert.equal(gateClosed.submitted.length, 0);

  const both = harness({ configured: false, readGate: async () => 'closed' as const });
  const r3 = await both.handle(post(GOOD));
  assert.ok([409, 503].includes(r3.status));
  assert.equal(both.submitted.length, 0);
  ok('missing key rejects on its own, closed gate rejects on its own, neither depends on the other');
}

// 13. the closed message is bilingual and carries the WhatsApp direction
{
  const { handle } = harness({ readGate: async () => 'closed' as const });
  const res = await handle(post(GOOD, 'https://fn.test/admissions-submit?locale=en'));
  const body = await res.json();
  assert.equal(body.message, CLOSED_MESSAGE.en);
  assert.ok(/واتساب|WhatsApp/.test(CLOSED_MESSAGE.ar + CLOSED_MESSAGE.en));
  ok('the closed message points at WhatsApp in both locales');
}

// 14. offline study is refused while the owner has it closed
{
  const { handle, submitted, logged } = harness({ readOfflineOpen: async () => false });
  const res = await handle(post({ ...GOOD, studyMode: 'offline' }));
  assert.equal(res.status, 409);
  const body = await res.json();
  assert.equal(body.error, 'offline_unavailable');
  assert.equal(body.message, OFFLINE_MESSAGE.ar);
  assert.equal(submitted.length, 0);
  assert.deepEqual(logged, ['offline_closed']);
  ok('offline is refused server-side while it is closed, whatever the form showed');
}

// 15. offline goes through once the owner opens it
{
  const { handle, submitted } = harness({ readOfflineOpen: async () => true });
  const res = await handle(post({ ...GOOD, studyMode: 'offline', studyPrivacy: 'private' }));
  assert.equal(res.status, 201);
  assert.equal(submitted[0].choices.studyMode, 'offline');
  assert.equal(submitted[0].choices.studyPrivacy, 'private');
  ok('offline and private are carried on the application once offline is open');
}

// 16. an unreadable offline flag counts as closed
{
  const { handle, submitted } = harness({ readOfflineOpen: async () => { throw new Error('rpc down'); } });
  const res = await handle(post({ ...GOOD, studyMode: 'offline' }));
  assert.equal(res.status, 409);
  assert.equal(submitted.length, 0);
  ok('an offline flag that cannot be read refuses the offline application');
}

// 17. the age band is enforced server-side, not only in the browser
{
  const { handle, submitted, logged } = harness({ readCourseBand: async () => ({ minAge: 8, maxAge: 10 }) });
  const res = await handle(post(GOOD));
  assert.equal(res.status, 422);
  const body = await res.json();
  assert.equal(body.error, 'outside_band');
  assert.equal(submitted.length, 0);
  assert.deepEqual(logged, ['outside_band']);
  ok('an application outside the programme band is refused at the function');
}

// 18. an unknown course is a refusal, not an unchecked write
{
  const { handle, submitted } = harness({ readCourseBand: async () => null });
  const res = await handle(post(GOOD));
  assert.equal(res.status, 422);
  const body = await res.json();
  assert.ok(body.fields.includes('courseId.unknown'));
  assert.equal(submitted.length, 0);
  ok('a course that cannot be read is refused');
}

// 19. the per-source limit refuses a script and says what to do
{
  const { handle, submitted, logged } = harness({ throttle: async () => 'limited' as const });
  const res = await handle(post(GOOD));
  assert.equal(res.status, 429);
  const body = await res.json();
  assert.equal(body.message, THROTTLED_MESSAGE.ar);
  assert.equal(submitted.length, 0);
  assert.deepEqual(logged, ['throttled']);
  ok('the per-source limit refuses with the WhatsApp sentence and writes nothing');
}

// 20. an unreadable counter is a refusal, not permission
{
  const { handle, submitted, logged } = harness({ throttle: async () => 'unavailable' as const });
  const res = await handle(post(GOOD));
  assert.equal(res.status, 429);
  assert.equal(submitted.length, 0);
  assert.deepEqual(logged, ['throttle_unavailable']);
  ok('a counter that cannot be read refuses the submission');
}

// 21. a second open application from the same family is caught, without naming anyone
{
  const { handle, submitted, logged } = harness({
    submit: async () => {
      const e = new Error('duplicate key value violates unique constraint "one_open_application_per_duplicate_key"');
      e.name = 'DuplicateApplication';
      throw e;
    },
  });
  const res = await handle(post(GOOD));
  assert.equal(res.status, 409);
  const body = await res.json();
  assert.equal(body.error, 'already_received');
  assert.equal(body.message, ALREADY_MESSAGE.ar);
  assert.equal(containsPlaintextPii(JSON.stringify(body), expected), false);
  assert.equal(submitted.length, 0);
  assert.deepEqual(logged, ['duplicate_application']);
  ok('a duplicate application is refused with a neutral sentence and no data');
}

// 22. the duplicate key itself: same family, same key; different family, different key
{
  const { computeDuplicateKey, decodeDuplicateKey } = await import(
    '../../supabase/functions/_shared/applicantKey.ts'
  );
  const key = decodeDuplicateKey('a'.repeat(64));
  const base = { guardianPhone: '+201091616307', dateOfBirth: '2012-05-04', studentName: 'Ahmed Mohamed Hassan' };
  const one = await computeDuplicateKey(key, base);
  const sameAgain = await computeDuplicateKey(key, { ...base, studentName: '  ahmed   MOHAMED hassan ' });
  const otherChild = await computeDuplicateKey(key, { ...base, studentName: 'Mona Mohamed Hassan' });
  const otherKey = await computeDuplicateKey(decodeDuplicateKey('b'.repeat(64)), base);
  assert.equal(one.length, 32);
  assert.deepEqual(Array.from(one), Array.from(sameAgain), 'the same family in another spelling is the same key');
  assert.notDeepEqual(Array.from(one), Array.from(otherChild), 'a sibling is a different application');
  assert.notDeepEqual(Array.from(one), Array.from(otherKey), 'the key depends on the secret');
  ok('the duplicate key is stable for one family, different for a sibling, and useless without the secret');
}

// 23. the age helper measures whole years the way the form does
{
  assert.equal(ageFromIso('2012-05-04', new Date('2026-12-20T00:00:00Z')), 14);
  assert.equal(ageFromIso('2012-12-31', new Date('2026-12-20T00:00:00Z')), 13);
  assert.equal(ageFromIso('not-a-date'), null);
  ok('the age is measured in whole years, and a malformed date is not an age');
}

console.log(`${pass} admissions-submit cases PASSED`);
