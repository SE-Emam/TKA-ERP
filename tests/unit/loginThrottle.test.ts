// Unit tests for the sign-in pacing helper.
// Run with: node --experimental-strip-types tests/unit/loginThrottle.test.ts
import assert from 'node:assert/strict';
import {
  COOLDOWN_AFTER_FAILURES,
  MAX_WAIT_MS,
  RESET_AFTER_MS,
  STORAGE_KEY,
  cooldownMs,
  describeAttempts,
  emptyAttemptState,
  progressiveDelayMs,
  readAttemptState,
  registerFailure,
  registerSuccess,
  waitRemainingMs,
  writeAttemptState,
  type AttemptState,
} from '../../src/lib/loginThrottle.ts';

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

class FakeStorage {
  private map = new Map<string, string>();
  getItem(key: string) { return this.map.has(key) ? this.map.get(key)! : null; }
  setItem(key: string, value: string) { this.map.set(key, value); }
  removeItem(key: string) { this.map.delete(key); }
}

function failures(count: number, now = 1_000_000): AttemptState {
  let state = emptyAttemptState();
  for (let i = 0; i < count; i += 1) state = registerFailure(state, now);
  return state;
}

test('the first two failures cause no wait', () => {
  assert.equal(progressiveDelayMs(1), 0);
  assert.equal(progressiveDelayMs(2), 0);
  assert.equal(waitRemainingMs(failures(2), 1_000_000), 0);
});

test('the delay grows and then stops growing', () => {
  const values = [3, 4, 5, 6, 7, 20].map(progressiveDelayMs);
  assert.deepEqual(values, [1_000, 2_000, 4_000, 8_000, 15_000, 15_000]);
});

test('a cooldown lock starts at the fifth failure and is capped at five minutes', () => {
  assert.equal(cooldownMs(COOLDOWN_AFTER_FAILURES - 1), 0);
  assert.equal(cooldownMs(5), 30_000);
  assert.equal(cooldownMs(6), 60_000);
  assert.equal(cooldownMs(7), 120_000);
  assert.equal(cooldownMs(8), MAX_WAIT_MS);
  assert.equal(cooldownMs(50), MAX_WAIT_MS);
});

test('no run of failures can ever lock the form for longer than five minutes', () => {
  for (let n = 1; n <= 60; n += 1) {
    assert.ok(waitRemainingMs(failures(n), 1_000_000) <= MAX_WAIT_MS, `failures=${n}`);
  }
});

test('the wait counts down to zero and stays there', () => {
  const state = failures(5, 1_000_000);
  assert.equal(waitRemainingMs(state, 1_000_000), 30_000);
  assert.equal(waitRemainingMs(state, 1_010_000), 20_000);
  assert.equal(waitRemainingMs(state, 1_030_000), 0);
  assert.equal(waitRemainingMs(state, 5_000_000), 0);
});

test('a quiet fifteen minutes stops an old run from counting', () => {
  const state = failures(6, 1_000_000);
  assert.ok(waitRemainingMs(state, 1_000_000 + RESET_AFTER_MS + 1) === 0);
});

test('success clears the record', () => {
  const state = registerSuccess();
  assert.deepEqual(state, emptyAttemptState());
  assert.equal(waitRemainingMs(state, 1_000_000), 0);
});

test('the view reports waiting, then locked, then a warning without a wait', () => {
  const three = failures(3, 1_000_000);
  assert.deepEqual(describeAttempts(three, 1_000_000), { notice: 'waiting', seconds: 1, failures: 3 });
  assert.deepEqual(describeAttempts(three, 1_001_000), { notice: 'waiting', seconds: 0, failures: 3 });
  const five = failures(5, 1_000_000);
  assert.equal(describeAttempts(five, 1_000_000).notice, 'locked');
  assert.equal(describeAttempts(five, 1_000_000).seconds, 30);
  assert.equal(describeAttempts(five, 2_000_000).notice, 'waiting');
});

test('the stored count survives a reload and clears on success', () => {
  const storage = new FakeStorage();
  writeAttemptState(storage, failures(4, 1_000_000));
  const read = readAttemptState(storage, 1_000_000);
  assert.equal(read.failures, 4);
  writeAttemptState(storage, registerSuccess());
  assert.equal(storage.getItem(STORAGE_KEY), null);
  assert.equal(readAttemptState(storage, 1_000_000).failures, 0);
});

test('malformed or hostile storage content is ignored, never trusted', () => {
  const storage = new FakeStorage();
  storage.setItem(STORAGE_KEY, '{"failures":"lots"}');
  assert.equal(readAttemptState(storage, 1_000_000).failures, 0);
  storage.setItem(STORAGE_KEY, 'not json at all');
  assert.equal(readAttemptState(storage, 1_000_000).failures, 0);
  storage.setItem(STORAGE_KEY, '{"failures":3,"lastFailureAt":999000,"delayUntil":1e18,"cooldownUntil":1e18}');
  // A forged far-future timestamp must not lock a real visitor out.
  const state = readAttemptState(storage, 1_000_000);
  assert.ok(waitRemainingMs(state, 1_000_000) <= MAX_WAIT_MS, 'forged timestamp clamped');
});

test('a null storage object is tolerated', () => {
  assert.equal(readAttemptState(null, 1_000_000).failures, 0);
  writeAttemptState(null, failures(3));
});

console.log(`${results.length} unit cases PASSED`);
