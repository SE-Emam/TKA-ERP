// Unit tests for the students-sheet sync.
//
// Approved registration plan rev 7 (2026-12-20), section 4.4: immediate plus a
// nightly reconciliation, identifiers only in the outbox, no personal data in a
// log line.
//
// Run with: node --experimental-strip-types tests/unit/studentsSheetSync.test.ts
import assert from 'node:assert/strict';
import {
  createStudentsSheetSyncHandler,
  retryDelayMinutes,
  type OutboxRow,
  type SheetRow,
  type SyncDeps,
  type SyncNote,
} from '../../supabase/functions/students-sheet-sync/handler.ts';

let pass = 0;
const ok = (label: string) => { pass += 1; console.log('PASS', label); };

const ROW: OutboxRow = {
  id: '11111111-1111-4111-8111-111111111111',
  eventKey: 'approved:22222222-2222-4222-8222-222222222222',
  event: 'approved',
  studentId: '33333333-3333-4333-8333-333333333333',
  admissionId: '22222222-2222-4222-8222-222222222222',
  attempts: 0,
};

const SHEET_ROW: SheetRow = {
  studentNationalId: '29901011234567',
  studentNameAr: 'أحمد محمد حسن',
  studentNameEn: 'Ahmed Mohamed Hassan',
  dateOfBirth: '2012-05-04',
  course: 'Tech Makers – Explorers',
  studyMode: 'online',
  studyPrivacy: 'group',
  address: '10 El Gaish Street, Zagazig',
  schoolGrade: null,
  guardianPhone: '201091616307',
  whatsapp: '201091616307',
  email: 'guardian@example.test',
  photoStatus: 'uploaded',
  photoReference: '33333333-3333-4333-8333-333333333333',
  approvalStatus: 'approved',
  studentRole: 'granted',
  registeredAt: '2026-12-20T09:00:00.000Z',
  approvedAt: '2026-12-20T10:00:00.000Z',
  dataCompletedAt: '2026-12-20T11:00:00.000Z',
  lastSyncAt: '2026-12-20T12:00:00.000Z',
  syncStatus: 'ok',
};

interface Calls {
  sent: { eventKey: string; row: SheetRow }[];
  notes: SyncNote[];
  sentMarks: string[];
  failedMarks: { id: string; attempts: number; code: string; next: string }[];
  heldMarks: string[];
  codes: string[];
}

function harness(overrides: Partial<SyncDeps> = {}) {
  const calls: Calls = { sent: [], notes: [], sentMarks: [], failedMarks: [], heldMarks: [], codes: [] };
  const handle = createStudentsSheetSyncHandler({
    configured: true,
    isAuthorised: () => true,
    readDue: async () => [ROW],
    buildRow: async () => SHEET_ROW,
    sendRow: async (args) => { calls.sent.push(args); return 'ok'; },
    sendNote: async (note) => { calls.notes.push(note); },
    markSent: async (id) => { calls.sentMarks.push(id); },
    markFailed: async (id, attempts, code, next) => { calls.failedMarks.push({ id, attempts, code, next }); },
    markHeld: async (id) => { calls.heldMarks.push(id); },
    countOpen: async () => ({ held: 2, failed: 1, approvedWithoutRow: 3 }),
    logCode: (code) => { calls.codes.push(code); },
    ...overrides,
  });
  return { handle, calls };
}

const post = (body: unknown = { mode: 'drain' }, secret = 'right') =>
  new Request('https://fn.test/students-sheet-sync', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', 'x-sync-secret': secret },
  });

// 1. the immediate path
{
  const { handle, calls } = harness();
  const res = await handle(post());
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body, { mode: 'drain', considered: 1, sent: 1, held: 0, failed: 0, missing: 0 });
  assert.equal(calls.sent.length, 1);
  assert.equal(calls.sent[0].row.studentNationalId, '29901011234567');
  assert.deepEqual(calls.sentMarks, [ROW.id]);
  assert.equal(calls.notes.length, 1);
  assert.equal(calls.notes[0].outcome, 'sent');
  assert.equal(calls.notes[0].key, '29901011234567', 'the sync tab records the key it wrote');
  ok('a due event is sent once, marked sent, and noted in the sync tab');
}

// 2. the hold rule: no national ID, no row
{
  const { handle, calls } = harness({ buildRow: async () => 'held' });
  const res = await handle(post());
  const body = await res.json();
  assert.equal(body.held, 1);
  assert.equal(body.sent, 0);
  assert.deepEqual(calls.heldMarks, [ROW.id]);
  assert.equal(calls.sent.length, 0);
  assert.equal(calls.notes[0].outcome, 'held');
  assert.equal(calls.notes[0].errorCode, 'national_id_missing');
  assert.equal(calls.notes[0].key, null);
  ok('an approved student with no national ID is held, not written as a blank row');
}

// 3. a failed send is retried, with a growing delay
{
  const { handle, calls } = harness({ sendRow: async () => 'failed' });
  const res = await handle(post());
  const body = await res.json();
  assert.equal(body.failed, 1);
  assert.equal(calls.failedMarks.length, 1);
  assert.equal(calls.failedMarks[0].attempts, 1);
  assert.equal(calls.failedMarks[0].code, 'send_failed');
  assert.ok(calls.failedMarks[0].next);
  assert.equal(calls.sentMarks.length, 0);
  assert.equal(calls.notes[0].outcome, 'failed');
  ok('a failed send is recorded with an attempt and a next attempt time');
}

// 4. a row that cannot be built fails loudly rather than sending blanks
{
  const { handle, calls } = harness({ buildRow: async () => 'missing' });
  const body = await (await handle(post()).then((r) => r)).json();
  assert.equal(body.missing, 1);
  assert.equal(calls.sent.length, 0);
  assert.equal(calls.failedMarks[0].code, 'row_unavailable');
  ok('an event whose data cannot be read is failed with its own code, not sent empty');
}

// 5. the nightly reconciliation reports what the sheet cannot show
{
  const { handle, calls } = harness();
  const res = await handle(post({ mode: 'reconcile' }));
  const body = await res.json();
  assert.equal(body.mode, 'reconcile');
  assert.deepEqual(body.open, { held: 2, failed: 1, approvedWithoutRow: 3 });
  assert.deepEqual(calls.codes, ['reconciled']);
  ok('the nightly pass sends what is due and reports held, failed and approved-with-no-row');
}

// 6. the guards
{
  const unauthorised = harness({ isAuthorised: () => false });
  assert.equal((await unauthorised.handle(post({}, 'wrong'))).status, 401);
  assert.deepEqual(unauthorised.calls.codes, ['unauthorised']);
  assert.equal(unauthorised.calls.sent.length, 0);

  const notConfigured = harness({ configured: false });
  assert.equal((await notConfigured.handle(post())).status, 503);

  const get = harness();
  assert.equal((await get.handle(new Request('https://fn.test/students-sheet-sync', { method: 'GET' }))).status, 405);
  ok('a wrong secret, a missing configuration and a GET are each refused');
}

// 7. the limit is bounded
{
  let asked = 0;
  const { handle } = harness({ readDue: async (limit) => { asked = limit; return []; } });
  await handle(post({ limit: 5000 }));
  assert.equal(asked, 50, 'the limit is capped at 50');
  await handle(post({ limit: 0 }));
  assert.equal(asked, 1, 'a zero limit becomes one');
  ok('the batch size is bounded at both ends');
}

// 8. no personal value ever reaches a log code
{
  const { handle, calls } = harness();
  await handle(post());
  const joined = calls.codes.join(' ');
  assert.equal(joined.includes('29901011234567'), false);
  assert.equal(joined.includes('Ahmed'), false);
  assert.equal(joined.includes(ROW.studentId as string), false);
  assert.deepEqual(calls.codes, []);
  ok('the function logs nothing for a normal drain, and never a value');
}

// 9. the retry ladder
{
  assert.deepEqual([1, 2, 3, 4, 5, 9].map(retryDelayMinutes), [1, 5, 15, 60, 360, 360]);
  ok('the retry ladder grows from a minute to six hours and stops there');
}

console.log(`${pass} students-sheet-sync cases PASSED`);
