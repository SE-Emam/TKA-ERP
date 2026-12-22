// Unit tests for the student-national-id edge function path (finding A11,
// option A: the trusted write). Identity, sealing and the database write are
// injected stubs: no Deno, no keys, no hosted project.
// Run with: node --experimental-strip-types tests/unit/studentNationalIdHandler.test.ts
import assert from 'node:assert/strict';
import {
  UNDER_REVIEW,
  createStudentNationalIdHandler,
  type WriteDeps,
  type Stage,
} from '../../supabase/functions/student-national-id/handler.ts';
import { ageInCompletedYears } from '../../supabase/functions/_shared/egyptianNationalId.ts';

const results: string[] = [];
async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    results.push(`PASS ${name}`);
  } catch (err) {
    results.push(`FAIL ${name}: ${(err as Error).message}`);
    throw err;
  }
}

const ID = '29901011234567';
const STUDENT = '00000000-0000-0000-0000-000000000001';
const CIPHER = new Uint8Array(43).fill(1);
/** The age the fixed number carries today: 29901011234567 was born 1999-01-01. */
const AGE = ageInCompletedYears('1999-01-01') ?? 27;
const HMAC = new Uint8Array(32).fill(2);

interface Harness {
  handle: (req: Request) => Promise<Response>;
  saved: Array<{ student_id: string; ciphertext: Uint8Array; hmac: Uint8Array; date_of_birth: string }>;
  sealed: string[];
  logs: Stage[];
}

function harness(overrides: Partial<WriteDeps> = {}): Harness {
  const saved: Harness['saved'] = [];
  const sealed: string[] = [];
  const logs: Stage[] = [];
  const deps: WriteDeps = {
    configured: true,
    authenticate: async () => ({ id: 'user-admin' }),
    mayWrite: async () => 'admin' as const,
    applicationDateOfBirth: async () => '1999-01-01',
    isBlocked: async () => false,
    seal: async (digits) => {
      sealed.push(digits);
      return { ciphertext: CIPHER, hmac: HMAC };
    },
    save: async (row) => {
      saved.push(row);
    },
    log: (stage) => logs.push(stage),
    ...overrides,
  };
  return { handle: createStudentNationalIdHandler(deps), saved, sealed, logs };
}

function post(body: unknown, locale: 'ar' | 'en' = 'ar'): Request {
  return new Request('https://example.test/student-national-id', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer stub', 'x-locale': locale },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

/** Every run of digits in a message, so a case can say exactly which numbers it carries. */
function digitsIn(text: string): string[] {
  return text.match(/\d+/g) ?? [];
}

const VALID = { student_id: STUDENT, national_id: ID, date_of_birth: '1999-01-01' };

await test('refuses a non-POST request', async () => {
  const h = harness();
  assert.equal((await h.handle(new Request('https://example.test', { method: 'GET' }))).status, 405);
  assert.equal(h.saved.length, 0);
});

await test('refuses when the keys are not configured', async () => {
  const h = harness({ configured: false });
  assert.equal((await h.handle(post(VALID))).status, 503);
  assert.equal(h.saved.length, 0);
});

await test('refuses a caller with no session', async () => {
  const h = harness({ authenticate: async () => null });
  assert.equal((await h.handle(post(VALID))).status, 401);
  assert.equal(h.saved.length, 0);
  assert.deepEqual(h.logs, ['authenticate:failed']);
});

await test('refuses a caller who may not write this record', async () => {
  const h = harness({ mayWrite: async () => null });
  assert.equal((await h.handle(post(VALID))).status, 403);
  assert.equal(h.saved.length, 0);
  assert.deepEqual(h.logs, ['authorise:denied']);
});

await test('a failing authorisation check is a refusal', async () => {
  const h = harness({
    mayWrite: async () => {
      throw new Error('rpc down');
    },
  });
  assert.equal((await h.handle(post(VALID))).status, 403);
  assert.equal(h.saved.length, 0);
});

await test('refuses a bad student id, national id or date of birth', async () => {
  const h = harness();
  assert.equal((await h.handle(post('{nope'))).status, 400);
  assert.equal((await h.handle(post({ ...VALID, student_id: 'not-a-uuid' }))).status, 400);
  assert.equal((await h.handle(post({ ...VALID, national_id: '123' }))).status, 400);
  assert.equal((await h.handle(post({ ...VALID, date_of_birth: '1999-02-31' }))).status, 400);
  assert.equal(h.saved.length, 0);
});

await test('seals the value and saves only ciphertext, index and date of birth', async () => {
  const h = harness();
  const res = await h.handle(post(VALID));
  assert.equal(res.status, 200);
  assert.deepEqual(JSON.parse(await res.text()), { status: 'saved' });
  assert.deepEqual(h.sealed, [ID]);
  assert.equal(h.saved.length, 1);
  assert.equal(h.saved[0].student_id, STUDENT);
  assert.equal(h.saved[0].date_of_birth, '1999-01-01');
  assert.deepEqual([...h.saved[0].ciphertext], [...CIPHER]);
  assert.deepEqual([...h.saved[0].hmac], [...HMAC]);
});

await test('the response never repeats the national ID', async () => {
  const h = harness();
  const res = await h.handle(post(VALID));
  assert.equal((await res.text()).includes(ID), false);
});

await test('reports a sealing failure and a refused write without echoing the value', async () => {
  const sealFails = harness({
    seal: async () => {
      throw new Error('key missing');
    },
  });
  assert.equal((await sealFails.handle(post(VALID))).status, 500);
  assert.deepEqual(sealFails.logs, ['save:failed']);

  const saveFails = harness({
    save: async () => {
      throw new Error(`write refused for ${ID}`);
    },
  });
  const res = await saveFails.handle(post(VALID));
  assert.equal(res.status, 500);
  assert.equal((await res.text()).includes(ID), false);
  assert.deepEqual(saveFails.logs, ['save:failed']);
});

await test('no log line ever contains the national ID or the student id', async () => {
  const h = harness();
  await h.handle(post(VALID));
  const joined = h.logs.join(' ');
  assert.equal(joined.includes(ID), false);
  assert.equal(joined.includes(STUDENT), false);
  assert.deepEqual(h.logs, ['save:ok']);
});

await test('a student writes their own national ID once approved, and never types the date', async () => {
  const h = harness({
    authenticate: async () => ({ id: STUDENT }),
    mayWrite: async () => 'self' as const,
    applicationDateOfBirth: async () => '2012-05-04',
  });
  const res = await h.handle(post({ student_id: STUDENT, national_id: ID }));
  assert.equal(res.status, 200);
  assert.equal(h.saved.length, 1);
  assert.equal(h.saved[0].date_of_birth, '2012-05-04', 'the date comes from the approved application');
});

await test('a student with no approved application is refused', async () => {
  const h = harness({
    authenticate: async () => ({ id: STUDENT }),
    mayWrite: async () => null,
  });
  assert.equal((await h.handle(post({ student_id: STUDENT, national_id: ID }))).status, 403);
  assert.equal(h.saved.length, 0);
});

await test('a student with no date on the application gets the date the number carries', async () => {
  // The number is 29901011234567: born 1999-01-01. This is the walk-in case.
  const h = harness({
    authenticate: async () => ({ id: STUDENT }),
    mayWrite: async () => 'self' as const,
    applicationDateOfBirth: async () => null,
  });
  const res = await h.handle(post({ student_id: STUDENT, national_id: ID }));
  assert.equal(res.status, 200);
  assert.equal(h.saved.length, 1);
  assert.equal(h.saved[0].date_of_birth, '1999-01-01', 'the date comes from the number itself');
});

await test('the sealed application wins when the two dates disagree, and the save says so', async () => {
  // The application says 2012-05-04; the number says 1999-01-01.
  const h = harness({
    authenticate: async () => ({ id: STUDENT }),
    mayWrite: async () => 'self' as const,
    applicationDateOfBirth: async () => '2012-05-04',
  });
  const res = await h.handle(post({ student_id: STUDENT, national_id: ID }));
  assert.equal(res.status, 200);
  assert.equal(h.saved[0].date_of_birth, '2012-05-04', 'the sealed date is what is stored');
  const body = await res.json() as { review?: boolean; message?: string };
  assert.equal(body.review, true, 'the family is told the academy will look at it');
  assert.ok(body.message && body.message.length > 0, 'and it is said in words');
});

await test('a number whose date is outside the course band is refused, and not saved', async () => {
  const h = harness({
    authenticate: async () => ({ id: STUDENT }),
    mayWrite: async () => 'self' as const,
    enrolledAgeBands: async () => [{ minAge: 8, maxAge: 16 }],
  });
  const res = await h.handle(post({ student_id: STUDENT, national_id: ID }));
  assert.equal(res.status, 422);
  assert.equal(h.saved.length, 0);
  const body = await res.json() as { error?: string; message?: string };
  assert.equal(body.error, 'age_out_of_band');
  assert.ok(body.message && body.message.length > 0);
});

// The refusal names the ages the student's own programme accepts (owner decision
// 2026-12-22), so a family can check the number before trying again instead of
// being sent to WhatsApp to guess. Only the band is named: the date of birth the
// number carries, the age computed from it and the number itself stay out of the
// message and out of the log, and the digits it does carry are checked below.
await test('the refusal names the band the programme accepts, in Arabic and English', async () => {
  const cases = [
    {
      locale: 'ar' as const,
      phrase: 'من 7 لـ18 سنة',
      subject: 'الفئة العمرية للبرنامج المسجل فيه الطالب',
      cta: 'واتساب الأكاديمية',
    },
    {
      locale: 'en' as const,
      phrase: 'ages 7 to 18',
      subject: 'the programme this student is registered in',
      cta: 'academy on WhatsApp',
    },
  ];
  for (const { locale, phrase, subject, cta } of cases) {
    const h = harness({
      authenticate: async () => ({ id: STUDENT }),
      mayWrite: async () => 'self' as const,
      enrolledAgeBands: async () => [{ minAge: 7, maxAge: 18 }],
    });
    const res = await h.handle(post({ student_id: STUDENT, national_id: ID }, locale));
    assert.equal(res.status, 422, `${locale}: refused`);
    const body = await res.json() as { error?: string; message?: string };
    const message = body.message ?? '';
    assert.equal(body.error, 'age_out_of_band', `${locale}: the same error code`);
    assert.ok(message.includes(phrase), `${locale}: names the band`);
    assert.ok(message.includes(subject), `${locale}: about this student's programme`);
    assert.ok(message.includes(cta), `${locale}: keeps the academy WhatsApp`);
    assert.deepEqual(digitsIn(message).sort(), ['18', '7'].sort(), `${locale}: the band's numbers and no others`);
    assert.equal(message.includes('1999'), false, `${locale}: no date of birth`);
    assert.equal(h.saved.length, 0, `${locale}: not saved`);
    assert.deepEqual(h.logs, ['birth_date:out_of_band'], `${locale}: the stage, and no values`);
  }
});

await test('a band open above a minimum is named as a minimum', async () => {
  const h = harness({
    authenticate: async () => ({ id: STUDENT }),
    mayWrite: async () => 'self' as const,
    enrolledAgeBands: async () => [{ minAge: AGE + 10, maxAge: null }],
  });
  const res = await h.handle(post({ student_id: STUDENT, national_id: ID }));
  assert.equal(res.status, 422);
  const body = await res.json() as { message?: string };
  const message = body.message ?? '';
  assert.ok(message.includes(`من ${AGE + 10} سنة أو أكبر`), 'the minimum is said as a minimum, not as a range');
  assert.deepEqual(digitsIn(message), [String(AGE + 10)], 'the minimum and no other number');
});

await test('a band open below a maximum is named as a maximum', async () => {
  const h = harness({
    authenticate: async () => ({ id: STUDENT }),
    mayWrite: async () => 'self' as const,
    enrolledAgeBands: async () => [{ minAge: null, maxAge: AGE - 10 }],
  });
  const res = await h.handle(post({ student_id: STUDENT, national_id: ID }));
  assert.equal(res.status, 422);
  const body = await res.json() as { message?: string };
  const message = body.message ?? '';
  assert.ok(message.includes(`لحد ${AGE - 10} سنة`), 'the maximum is said as a maximum, not as a range');
  assert.deepEqual(digitsIn(message), [String(AGE - 10)], 'the maximum and no other number');
});

await test('several programmes are named as separate ranges, each one once', async () => {
  // The same band twice is one range to a reader, and the order the database
  // returns the rows in is not the order a family should read them in.
  const bands = [
    { minAge: 14, maxAge: 18 },
    { minAge: 7, maxAge: 10 },
    { minAge: 7, maxAge: 10 },
  ];
  const cases = [
    {
      locale: 'ar' as const,
      phrase: 'من 7 لـ10 سنة أو من 14 لـ18 سنة',
      subject: 'الفئة العمرية للبرامج المسجل فيها الطالب',
    },
    {
      locale: 'en' as const,
      phrase: 'ages 7 to 10 or ages 14 to 18',
      subject: 'the programmes this student is registered in',
    },
  ];
  for (const { locale, phrase, subject } of cases) {
    const h = harness({
      authenticate: async () => ({ id: STUDENT }),
      mayWrite: async () => 'self' as const,
      enrolledAgeBands: async () => bands,
    });
    const res = await h.handle(post({ student_id: STUDENT, national_id: ID }, locale));
    assert.equal(res.status, 422, `${locale}: refused`);
    const body = await res.json() as { message?: string };
    const message = body.message ?? '';
    assert.ok(message.includes(subject), `${locale}: about this student's programmes, plural`);
    assert.ok(message.includes(phrase), `${locale}: the ranges, in order, joined as alternatives`);
    assert.equal(message.split(phrase).length - 1, 1, `${locale}: the whole set said once, not repeated`);
    assert.deepEqual(digitsIn(message).sort(), ['10', '14', '18', '7'].sort(), `${locale}: the bands' numbers and no others`);
    assert.equal(message.includes('1999'), false, `${locale}: no date of birth`);
    assert.deepEqual(h.logs, ['birth_date:out_of_band'], `${locale}: the stage, and no values`);
  }
});

await test('a band that fits is still saved, with no refusal message at all', async () => {
  const h = harness({
    authenticate: async () => ({ id: STUDENT }),
    mayWrite: async () => 'self' as const,
    enrolledAgeBands: async () => [{ minAge: 7, maxAge: 18 }, { minAge: 24, maxAge: null }],
  });
  const res = await h.handle(post({ student_id: STUDENT, national_id: ID }));
  assert.equal(res.status, 200);
  const body = await res.json() as { status?: string; message?: string };
  assert.deepEqual(body, { status: 'saved' });
  assert.equal(h.saved.length, 1);
  assert.deepEqual(h.logs, ['save:ok']);
});

await test('a number whose date fits the course band is saved', async () => {
  const h = harness({
    authenticate: async () => ({ id: STUDENT }),
    mayWrite: async () => 'self' as const,
    enrolledAgeBands: async () => [{ minAge: 24, maxAge: null }],
  });
  const res = await h.handle(post({ student_id: STUDENT, national_id: ID }));
  assert.equal(res.status, 200);
  assert.equal(h.saved.length, 1);
});

await test('a number whose digits cannot be read is refused with words, not values', async () => {
  const h = harness();
  const res = await h.handle(post({ ...VALID, national_id: '29902301234567' }));
  assert.equal(res.status, 400);
  const body = await res.json() as { error?: string; message?: string };
  assert.equal(body.error, 'impossible_date');
  assert.ok(body.message && body.message.length > 0);
  assert.equal(JSON.stringify(body).includes('29902301234567'), false, 'no number in the answer');
});

await test('a blocked number gets the neutral under-review answer and is not saved', async () => {
  const h = harness({ isBlocked: async () => true });
  const res = await h.handle(post(VALID));
  assert.equal(res.status, 409);
  const body = await res.json();
  assert.equal(body.error, 'under_review');
  assert.equal(body.message, UNDER_REVIEW.ar);
  assert.equal(JSON.stringify(body).includes(ID), false);
  assert.equal(h.saved.length, 0);
  assert.deepEqual(h.logs, ['blocked']);
});

await test('a number already on another record gets the same neutral answer', async () => {
  const h = harness({
    save: async () => {
      throw new Error('duplicate key value violates unique constraint "student_private_data_national_id_lookup_hmac_key"');
    },
  });
  const res = await h.handle(post(VALID));
  assert.equal(res.status, 409);
  const body = await res.json();
  assert.equal(body.message, UNDER_REVIEW.ar);
  assert.equal(JSON.stringify(body).includes('duplicate'), false);
  assert.deepEqual(h.logs, ['duplicate']);
});

console.log(results.join('\n'));
console.log(`\n${results.length} unit cases PASSED`);
