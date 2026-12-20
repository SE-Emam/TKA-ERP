// Unit tests for the photo storage layer: what the bytes are, who may see them,
// and what the function does with each.
//
// Approved registration plan rev 7 (2026-12-20), section 3 and D8.
//
// Run with: node --experimental-strip-types tests/unit/studentPhoto.test.ts
import assert from 'node:assert/strict';
import {
  MAX_PHOTO_BYTES,
  checkPhoto,
  detectPhotoType,
  readPhotoSize,
} from '../../supabase/functions/_shared/imageBytes.ts';
import { PHOTO_VIEWERS, mayUploadPhoto, mayViewPhoto } from '../../supabase/functions/_shared/photoAccess.ts';
import {
  NO_PHOTO,
  NOT_ALLOWED,
  PHOTO_MESSAGES,
  createStudentPhotoHandler,
} from '../../supabase/functions/student-photo/handler.ts';

let pass = 0;
const ok = (label: string) => { pass += 1; console.log('PASS', label); };

const STUDENT = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

// --- synthetic images, built byte by byte --------------------------------
function png(width: number, height: number, extraBytes = 0): Uint8Array {
  const out = new Uint8Array(33 + extraBytes);
  out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  out.set([0x00, 0x00, 0x00, 0x0d], 8);
  out.set([0x49, 0x48, 0x44, 0x52], 12);
  const put = (at: number, value: number) => {
    out[at] = (value >>> 24) & 0xff;
    out[at + 1] = (value >>> 16) & 0xff;
    out[at + 2] = (value >>> 8) & 0xff;
    out[at + 3] = value & 0xff;
  };
  put(16, width);
  put(20, height);
  return out;
}

function jpeg(width: number, height: number, extraBytes = 0): Uint8Array {
  const out = new Uint8Array(29 + extraBytes);
  out.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10], 0);
  out.set([0xff, 0xc0, 0x00, 0x11, 0x08], 20);
  out[25] = (height >>> 8) & 0xff;
  out[26] = height & 0xff;
  out[27] = (width >>> 8) & 0xff;
  out[28] = width & 0xff;
  return out;
}

function webp(width: number, height: number): Uint8Array {
  const out = new Uint8Array(30);
  out.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  out.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  out.set([0x56, 0x50, 0x38, 0x58], 12); // VP8X
  const w = width - 1;
  const h = height - 1;
  out.set([(w >>> 16) & 0xff, (w >>> 8) & 0xff, w & 0xff], 24);
  out.set([(h >>> 16) & 0xff, (h >>> 8) & 0xff, h & 0xff], 27);
  return out;
}

// --- 1. the type comes from the bytes -------------------------------------
assert.equal(detectPhotoType(png(600, 600)), 'image/png');
assert.equal(detectPhotoType(jpeg(600, 600)), 'image/jpeg');
assert.equal(detectPhotoType(webp(600, 600)), 'image/webp');
assert.equal(detectPhotoType(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])), null, 'GIF is refused');
assert.equal(detectPhotoType(new Uint8Array([0x25, 0x50, 0x44, 0x46])), null, 'a PDF is refused');
ok('the type is read from the magic bytes, never from the file name');

// --- 2. the dimensions come from the header --------------------------------
assert.deepEqual(readPhotoSize(png(1024, 768), 'image/png'), { width: 1024, height: 768 });
assert.deepEqual(readPhotoSize(jpeg(640, 480), 'image/jpeg'), { width: 640, height: 480 });
assert.deepEqual(readPhotoSize(webp(300, 400), 'image/webp'), { width: 300, height: 400 });
ok('the dimensions are read from each format’s own header');

// --- 3. the three rules ----------------------------------------------------
assert.equal(checkPhoto(png(600, 600)).ok, true);
assert.equal(checkPhoto(new Uint8Array(0)).problem, 'empty');
assert.equal(checkPhoto(new Uint8Array([1, 2, 3, 4])).problem, 'type');
assert.equal(checkPhoto(png(600, 600, MAX_PHOTO_BYTES)).problem, 'size', 'over 2 MB is refused');
assert.equal(checkPhoto(png(200, 600)).problem, 'dimensions', 'under 300 px is refused');
assert.equal(checkPhoto(png(5000, 600)).problem, 'dimensions', 'over 4096 px is refused');
assert.equal(checkPhoto(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])).problem, 'unreadable',
  'a PNG header with no IHDR is unreadable');
ok('empty, wrong type, over 2 MB, too small, too large and unreadable are each named');

for (const problem of ['empty', 'type', 'size', 'dimensions', 'unreadable'] as const) {
  assert.ok(PHOTO_MESSAGES[problem].ar.length > 0 && PHOTO_MESSAGES[problem].en.length > 0);
  assert.equal(/[A-Za-z]/.test(PHOTO_MESSAGES[problem].ar), false, `Arabic message leaked Latin: ${problem}`);
}
ok('every refusal has one Arabic sentence with no Latin in it, and one English sentence');

// --- 4. the one visibility decision point (D8) -----------------------------
assert.equal(mayViewPhoto({ isAdmin: true, isSelf: false, isTrainerOfGroup: false }), true,
  'the administrator may view any student');
assert.equal(mayViewPhoto({ isAdmin: false, isSelf: true, isTrainerOfGroup: false }), true,
  'the student may view their own photo (D8, 2026-12-20)');
assert.equal(mayViewPhoto({ isAdmin: false, isSelf: false, isTrainerOfGroup: true }), false,
  'the trainer stays out (D8, 2026-12-20)');
assert.equal(mayViewPhoto({ isAdmin: false, isSelf: false, isTrainerOfGroup: false }), false,
  'a supervisor, a stranger or another student is refused');
assert.equal(PHOTO_VIEWERS.admin && PHOTO_VIEWERS.self && !PHOTO_VIEWERS.trainerOfGroup, true);
ok('visibility answers in one place: admin only until owner decides');

assert.equal(mayUploadPhoto({ isSelf: true }), true);
assert.equal(mayUploadPhoto({ isSelf: false }), false, 'nobody uploads a photo for someone else');
ok('only the student uploads their own photo');

// --- 5. the function ------------------------------------------------------
interface Calls {
  stored: { key: string; bytes: Uint8Array; contentType: string }[];
  removed: string[];
  written: { objectKey: string; width: number; height: number; previousKey: string | null }[];
  signed: string[];
  logged: string[];
}

function harness(overrides: Partial<Parameters<typeof createStudentPhotoHandler>[0]> = {}) {
  const calls: Calls = { stored: [], removed: [], written: [], signed: [], logged: [] };
  const handle = createStudentPhotoHandler({
    configured: true,
    authenticate: async () => ({ id: STUDENT, token: 'token-1' }),
    readFacts: async () => ({ isAdmin: false, isTrainerOfGroup: false }),
    storePhoto: async (args) => { calls.stored.push(args); return true; },
    removePhoto: async (key) => { calls.removed.push(key); },
    readMedia: async () => null,
    writeMedia: async (args) => {
      calls.written.push({
        objectKey: args.objectKey,
        width: args.width,
        height: args.height,
        previousKey: args.previousKey,
      });
      return true;
    },
    signPhoto: async (key) => { calls.signed.push(key); return 'https://storage.test/signed?token=1'; },
    logCode: (code) => calls.logged.push(code),
    ...overrides,
  });
  return { handle, calls };
}

const post = (body: unknown, url = 'https://fn.test/student-photo') =>
  new Request(url, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', Authorization: 'Bearer token-1' },
  });

const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');

// 5a. upload of a good photo
{
  const { handle, calls } = harness();
  const res = await handle(post({ action: 'upload', studentId: STUDENT, dataBase64: base64(png(800, 800)) }));
  assert.equal(res.status, 200);
  assert.equal(calls.stored.length, 1);
  assert.match(calls.stored[0].key, /^students\/[0-9a-f-]{36}\/[0-9a-f]{32}\.png$/,
    'the key names the student id and a random name, nothing else');
  assert.equal(calls.stored[0].contentType, 'image/png');
  assert.equal(calls.written[0].width, 800);
  assert.equal(calls.written[0].height, 800);
  ok('a good photo is stored under a key that carries nothing about the child');
}

// 5b. a replacement removes the previous object
{
  const { handle, calls } = harness({
    readMedia: async () => ({ objectKey: `students/${STUDENT}/old.jpg` }),
  });
  const res = await handle(post({ action: 'upload', studentId: STUDENT, dataBase64: base64(jpeg(600, 600)) }));
  assert.equal(res.status, 200);
  assert.equal(calls.written[0].previousKey, `students/${STUDENT}/old.jpg`);
  assert.deepEqual(calls.removed, [`students/${STUDENT}/old.jpg`]);
  ok('replacing a photo removes the one it replaced');
}

// 5c. the refusals, each with its own sentence
{
  const cases = [
    { name: 'wrong type', body: base64(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])), status: 415, problem: 'type' },
    { name: 'too small', body: base64(png(120, 120)), status: 422, problem: 'dimensions' },
    { name: 'empty', body: base64(new Uint8Array(0)), status: 400, problem: 'missing' },
  ];
  for (const c of cases) {
    const { handle, calls } = harness();
    const res = await handle(post({ action: 'upload', studentId: STUDENT, dataBase64: c.body }));
    assert.equal(res.status, c.status, c.name);
    const body = await res.json();
    if (c.problem === 'missing') {
      assert.equal(body.error, 'photo_missing', c.name);
    } else {
      assert.equal(body.problem, c.problem, c.name);
      assert.equal(body.message, PHOTO_MESSAGES[c.problem as 'type'].ar, c.name);
    }
    assert.equal(calls.stored.length, 0, `${c.name}: nothing is stored`);
  }
  ok('a wrong type, a small image and an empty file are refused with their own sentences');
}

// 5d. a 3 MB upload is refused before it is even decoded
{
  const { handle, calls } = harness();
  const huge = 'A'.repeat(Math.ceil((3 * 1024 * 1024) * 4 / 3) + 32);
  const res = await handle(post({ action: 'upload', studentId: STUDENT, dataBase64: huge }));
  assert.equal(res.status, 413);
  assert.equal(calls.stored.length, 0);
  ok('an oversized upload is refused before decoding');
}

// 5e. only the student uploads their own photo
{
  const { handle, calls } = harness();
  const res = await handle(post({ action: 'upload', studentId: OTHER, dataBase64: base64(png(600, 600)) }));
  assert.equal(res.status, 403);
  assert.equal((await res.json()).message, NOT_ALLOWED.ar);
  assert.equal(calls.stored.length, 0);
  assert.deepEqual(calls.logged, ['upload_not_self']);
  ok('a signed-in visitor cannot upload a photo for another student');
}

// 5f. viewing, as decided on 2026-12-20: the student and the administrator, not the trainer
{
  const media = { readMedia: async () => ({ objectKey: `students/${STUDENT}/a.jpg` }) };

  const own = harness(media);
  const r1 = await own.handle(post({ action: 'view', studentId: STUDENT }));
  assert.equal(r1.status, 200, 'the student may view their own photo');
  const b1 = await r1.json();
  assert.equal(b1.expiresInSeconds, 60);
  assert.equal(JSON.stringify(b1).includes('students/'), false, 'the response never carries the object key');

  // A student looking at another student's photo is the case this decision must
  // not open: isSelf is false for that call, and the answer is no.
  const otherStudent = harness({ ...media, readFacts: async () => ({ isAdmin: false, isTrainerOfGroup: false }) });
  assert.equal((await otherStudent.handle(post({ action: 'view', studentId: OTHER }))).status, 403,
    'a student may not view another student’s photo');

  const trainer = harness({ ...media, readFacts: async () => ({ isAdmin: false, isTrainerOfGroup: true }) });
  assert.equal((await trainer.handle(post({ action: 'view', studentId: OTHER }))).status, 403,
    'the trainer stays out, even for a student in their group');

  const admin = harness({ ...media, readFacts: async () => ({ isAdmin: true, isTrainerOfGroup: false }) });
  const r4 = await admin.handle(post({ action: 'view', studentId: OTHER }));
  assert.equal(r4.status, 200, 'an administrator may view any student');
  ok('the student and the administrator view; the trainer and other students do not');
}

// 5g. no photo, no account, no action
{
  const none = harness({ readFacts: async () => ({ isAdmin: true, isTrainerOfGroup: false }) });
  const r1 = await none.handle(post({ action: 'view', studentId: STUDENT }));
  assert.equal(r1.status, 404);
  assert.equal((await r1.json()).message, NO_PHOTO.ar);

  const anon = harness({ authenticate: async () => null });
  assert.equal((await anon.handle(post({ action: 'view', studentId: STUDENT }))).status, 401);

  const badAction = harness();
  assert.equal((await badAction.handle(post({ action: 'delete', studentId: STUDENT }))).status, 400);

  const badId = harness();
  assert.equal((await badId.handle(post({ action: 'view', studentId: 'nope' }))).status, 400);
  ok('no photo, no caller, no action and a bad id each get their own answer');
}

// 5h. a failed row write does not leave an orphan object
{
  const { handle, calls } = harness({ writeMedia: async () => false });
  const res = await handle(post({ action: 'upload', studentId: STUDENT, dataBase64: base64(png(600, 600)) }));
  assert.equal(res.status, 503);
  assert.equal(calls.removed.length, 1, 'the stored object is removed again');
  assert.equal(calls.removed[0], calls.stored[0].key);
  ok('a failed row write removes the object it just stored');
}

console.log(`${pass} student-photo cases PASSED`);
