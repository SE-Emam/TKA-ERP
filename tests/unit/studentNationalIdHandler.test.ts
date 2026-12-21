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

function post(body: unknown): Request {
  return new Request('https://example.test/student-national-id', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer stub' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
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
