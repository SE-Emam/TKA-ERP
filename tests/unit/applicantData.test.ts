import assert from 'node:assert/strict';
import {
  APPLICANT_FIELDS,
  KeyNotConfiguredError,
  applicantAad,
  containsPlaintextPii,
  decodeApplicantKey,
  openApplicantData,
  readKeyVersion,
  sealApplicantData,
  sealedKeyVersion,
  type ApplicantData,
} from '../../supabase/functions/_shared/applicantData.ts';

const KEY_HEX = 'a'.repeat(64);
const KEY = decodeApplicantKey(KEY_HEX);
const OTHER_KEY = decodeApplicantKey('b'.repeat(64));
const row = { id: '11111111-1111-4111-8111-111111111111', applicantUserId: 'user-1', kind: 'student_course', courseId: 'course-1' };

const sample: ApplicantData = {
  studentName: 'Ahmed Mohamed Hassan',
  studentNameAr: 'أحمد محمد حسن',
  dateOfBirth: '2012-05-04',
  country: 'EG',
  guardianPhone: '+201091616307',
  whatsapp: '+201091616307',
  address: '10 El Gaish Street, Zagazig',
  email: 'guardian@example.com',
  nationalId: '29901011234567',
  courseId: 'course-1',
};

let pass = 0;
const ok = (label: string) => { pass += 1; console.log('PASS', label); };

// round trip
const blob = await sealApplicantData(sample, KEY, 1, applicantAad(row));
const opened = await openApplicantData(blob, KEY, applicantAad(row));
assert.deepEqual(opened, sample);
ok('round-trips every field exactly');

// every field is actually inside the sealed payload
assert.equal(Object.keys(opened).length, APPLICANT_FIELDS.length + 1);
for (const field of APPLICANT_FIELDS) assert.equal(opened[field], sample[field]);
ok('carries every form field, plus the national ID an older application holds');

// a new application carries no national ID and opens exactly as before
const { nationalId: _retired, ...withoutId } = sample;
const newBlob = await sealApplicantData(withoutId, KEY, 1, applicantAad(row));
const openedNew = await openApplicantData(newBlob, KEY, applicantAad(row));
assert.equal(Object.keys(openedNew).length, APPLICANT_FIELDS.length);
assert.equal('nationalId' in openedNew, false);
assert.equal(openedNew.studentNameAr, sample.studentNameAr);
ok('a new application seals without a national ID and keeps the Arabic name');

// no plaintext anywhere in the stored bytes
const bytes = new TextDecoder('utf-8', { fatal: false }).decode(blob);
for (const value of [sample.studentName, sample.email, sample.nationalId, sample.guardianPhone, sample.address]) {
  assert.equal(bytes.includes(value), false, `${value} leaked into the sealed blob`);
}
ok('sealed blob contains no plaintext name, email, phone, address or national id');

// key version is recorded
assert.equal(sealedKeyVersion(blob), 1);
ok('records the key version with the blob');

// wrong key fails
await assert.rejects(() => openApplicantData(blob, OTHER_KEY, applicantAad(row)));
ok('a different key cannot open the blob');

// aad binding: same key, different row -> fails
await assert.rejects(() =>
  openApplicantData(blob, KEY, applicantAad({ ...row, id: '22222222-2222-4222-8222-222222222222' })),
);
ok('blob cannot be moved to another admission row');

// iv is fresh per seal
const blob2 = await sealApplicantData(sample, KEY, 1, applicantAad(row));
assert.notDeepEqual(Array.from(blob.slice(2, 14)), Array.from(blob2.slice(2, 14)));
ok('uses a fresh iv for every seal');

// fail closed on a missing or malformed key
assert.throws(() => decodeApplicantKey(undefined), KeyNotConfiguredError);
assert.throws(() => decodeApplicantKey(''), KeyNotConfiguredError);
assert.throws(() => decodeApplicantKey('short'), KeyNotConfiguredError);
ok('missing or malformed key refuses to configure');

// key version must be a real version
assert.equal(readKeyVersion('1'), 1);
assert.throws(() => readKeyVersion(undefined), KeyNotConfiguredError);
assert.throws(() => readKeyVersion('0'), KeyNotConfiguredError);
assert.throws(() => readKeyVersion('256'), KeyNotConfiguredError);
assert.throws(() => readKeyVersion('abc'), KeyNotConfiguredError);
ok('key version is required and bounded');

// log guard
assert.equal(containsPlaintextPii('refused: 29901011234567', sample), true);
assert.equal(containsPlaintextPii('refused: guardian@example.com', sample), true);
assert.equal(containsPlaintextPii('refused: Ahmed Mohamed Hassan', sample), true);
assert.equal(containsPlaintextPii('refused: +201091616307', sample), true);
assert.equal(containsPlaintextPii('admissions-submit: key not configured', sample), false);
assert.equal(containsPlaintextPii('admission 3f2a recorded, key version 1', sample), false);
ok('the log guard flags PII and clears a clean line');

console.log(`${pass} applicant-data cases PASSED`);
