// Unit tests for the guardian contact request helpers.
// Run with: node --experimental-strip-types tests/unit/contactRequest.test.ts
import assert from 'node:assert/strict';
import {
  CONTACT_REQUEST_QUEUE_SELECT,
  countContactRequestsByStatus,
  filterContactRequests,
  formatContactRequestDate,
  isValidContactPhone,
  isValidGuardianName,
  mapContactRequestRow,
  normalizeContactPhone,
  normalizeGuardianName,
  validateContactRequest,
  type ContactRequestQueueRow,
} from '../../src/lib/contactRequest.ts';

const results: string[] = [];
function test(name: string, fn: () => void) {
  try {
    fn();
    results.push(`PASS ${name}`);
  } catch (err) {
    results.push(`FAIL ${name}: ${(err as Error).message}`);
    throw err;
  }
}

test('normalizes the ways one Egyptian mobile number is typed', () => {
  assert.equal(normalizeContactPhone('01012345678'), '+201012345678');
  assert.equal(normalizeContactPhone('010 1234 5678'), '+201012345678');
  assert.equal(normalizeContactPhone('010-1234-5678'), '+201012345678');
  assert.equal(normalizeContactPhone('+20 101 234 5678'), '+201012345678');
  assert.equal(normalizeContactPhone('00201012345678'), '+201012345678');
  assert.equal(normalizeContactPhone('201012345678'), '+201012345678');
  assert.equal(normalizeContactPhone('1012345678'), '+201012345678');
});

test('normalizes a landline and keeps a foreign number as typed', () => {
  assert.equal(normalizeContactPhone('0223456789'), '+20223456789');
  assert.equal(normalizeContactPhone('966 50 123 4567'), '+966501234567');
});

test('an empty or letter-only value normalizes to nothing', () => {
  assert.equal(normalizeContactPhone(''), '');
  assert.equal(normalizeContactPhone('   '), '');
  assert.equal(normalizeContactPhone('call me'), '');
});

test('accepts the stored shape the database check enforces', () => {
  assert.equal(isValidContactPhone('+201012345678'), true);
  assert.equal(isValidContactPhone('+966501234567'), true);
  assert.equal(isValidContactPhone('+2010'), false, 'too short for an Egyptian number');
  assert.equal(isValidContactPhone('12345'), false, 'five digits is not a phone number');
  assert.equal(isValidContactPhone('+2010123456789012'), false, 'sixteen digits exceeds the check');
  assert.equal(isValidContactPhone('01012345678'), true, 'the check allows a local form as well');
});

test('guardian names are trimmed, collapsed and letter-checked', () => {
  assert.equal(normalizeGuardianName('  Mona   Adel  '), 'Mona Adel');
  assert.equal(normalizeGuardianName('منى عادل'), 'منى عادل');
  assert.equal(isValidGuardianName('Mona Adel'), true);
  assert.equal(isValidGuardianName('منى عادل'), true);
  assert.equal(isValidGuardianName('M'), false);
  assert.equal(isValidGuardianName('12345'), false);
  assert.equal(isValidGuardianName('x'.repeat(81)), false);
});

test('a complete request validates with no errors', () => {
  assert.deepEqual(
    validateContactRequest({ guardianName: 'Mona Adel', phone: '01012345678', consentGiven: true }),
    [],
  );
});

test('every missing or wrong field is reported once', () => {
  assert.deepEqual(
    validateContactRequest({ guardianName: '', phone: '', consentGiven: false }),
    ['name_required', 'phone_required', 'consent_required'],
  );
  assert.deepEqual(
    validateContactRequest({ guardianName: 'M', phone: '12345', consentGiven: true }),
    ['name_length', 'phone_invalid'],
  );
  assert.deepEqual(
    validateContactRequest({ guardianName: 'Mona Adel', phone: '01012345678', consentGiven: false }),
    ['consent_required'],
  );
});

test('the queue select names every column the screen renders', () => {
  for (const column of ['id', 'guardian_name', 'phone', 'locale', 'consent_given', 'status', 'created_at']) {
    assert.ok(CONTACT_REQUEST_QUEUE_SELECT.includes(column), `select is missing ${column}`);
  }
  assert.ok(CONTACT_REQUEST_QUEUE_SELECT.includes('course:courses(id, title)'));
});

test('maps a staff queue row and keeps the programme title', () => {
  const row = mapContactRequestRow({
    id: '11111111-1111-1111-1111-111111111111',
    guardian_name: '  منى عادل  ',
    phone: '+201012345678',
    locale: 'ar',
    consent_given: true,
    status: 'new',
    created_at: '2026-12-15T09:30:00.000Z',
    course: { id: 'c1', title: 'Tech Makers' },
  });
  assert.ok(row);
  assert.equal(row.guardianName, 'منى عادل');
  assert.equal(row.phone, '+201012345678');
  assert.equal(row.status, 'new');
  assert.equal(row.programmeTitle, 'Tech Makers');
  assert.equal(row.consentGiven, true);
});

test('tolerates a relation returned as an array, and a missing programme', () => {
  const withArray = mapContactRequestRow({
    id: 'i2',
    guardian_name: 'Mona Adel',
    phone: '+201012345678',
    status: 'contacted',
    course: [{ id: 'c1', title: 'Techno Math' }],
  });
  assert.equal(withArray?.programmeTitle, 'Techno Math');

  const withoutCourse = mapContactRequestRow({
    id: 'i3',
    guardian_name: 'Mona Adel',
    phone: '+201012345678',
    status: 'closed',
  });
  assert.equal(withoutCourse?.programmeTitle, null);
  assert.equal(withoutCourse?.locale, 'ar', 'an unknown locale falls back to Arabic');
});

test('drops a row it cannot render safely', () => {
  assert.equal(mapContactRequestRow(null), null);
  assert.equal(mapContactRequestRow({ guardian_name: 'Mona Adel', phone: '+201012345678', status: 'new' }), null, 'no id');
  assert.equal(mapContactRequestRow({ id: 'i4', phone: '+201012345678', status: 'new' }), null, 'no name');
  assert.equal(mapContactRequestRow({ id: 'i5', guardian_name: 'Mona Adel', status: 'new' }), null, 'no phone');
  assert.equal(
    mapContactRequestRow({ id: 'i6', guardian_name: 'Mona Adel', phone: '+201012345678', status: 'pending' }),
    null,
    'an unknown status is refused rather than shown',
  );
});

const queueRows: ContactRequestQueueRow[] = [
  { id: 'a', guardianName: 'A', phone: '+201000000001', locale: 'ar', consentGiven: true, status: 'new', createdAt: '2026-12-15T09:00:00.000Z', programmeTitle: null },
  { id: 'b', guardianName: 'B', phone: '+201000000002', locale: 'ar', consentGiven: true, status: 'contacted', createdAt: '2026-12-14T09:00:00.000Z', programmeTitle: 'Tech Makers' },
  { id: 'c', guardianName: 'C', phone: '+201000000003', locale: 'en', consentGiven: true, status: 'closed', createdAt: '2026-12-13T09:00:00.000Z', programmeTitle: null },
  { id: 'd', guardianName: 'D', phone: '+201000000004', locale: 'ar', consentGiven: true, status: 'new', createdAt: '2026-12-12T09:00:00.000Z', programmeTitle: null },
];

test('filters the queue by status and keeps every row for "all"', () => {
  assert.equal(filterContactRequests(queueRows, 'all').length, 4);
  assert.deepEqual(filterContactRequests(queueRows, 'new').map((row) => row.id), ['a', 'd']);
  assert.deepEqual(filterContactRequests(queueRows, 'contacted').map((row) => row.id), ['b']);
  assert.deepEqual(filterContactRequests(queueRows, 'closed').map((row) => row.id), ['c']);
});

test('counts each status, including the ones at zero', () => {
  assert.deepEqual(countContactRequestsByStatus(queueRows), { new: 2, contacted: 1, closed: 1 });
  assert.deepEqual(countContactRequestsByStatus([]), { new: 0, contacted: 0, closed: 0 });
});

test('formats a queue date for both locales and refuses junk', () => {
  assert.equal(formatContactRequestDate('', 'en'), '—');
  assert.equal(formatContactRequestDate('not-a-date', 'ar'), '—');
  const en = formatContactRequestDate('2026-12-15T09:30:00.000Z', 'en');
  assert.ok(en.includes('2026'), en);
  const ar = formatContactRequestDate('2026-12-15T09:30:00.000Z', 'ar');
  assert.ok(ar.length > 0 && ar !== '—', ar);
});

console.log(results.join('\n'));
console.log(`\n${results.length} unit cases PASSED`);
