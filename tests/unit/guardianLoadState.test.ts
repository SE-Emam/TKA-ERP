// D-T11 regression: the guardian desk must never report "no linked student"
// while a read is in flight or after a read failed.
//
// Run with: node --experimental-strip-types tests/unit/guardianLoadState.test.ts
import assert from 'node:assert/strict';
import { resolveGuardianPhase, shouldRetryEmptyRead } from '../../src/features/guardian/guardianLoadState.ts';

const results: string[] = [];
function test(name: string, fn: () => void) {
  fn();
  results.push(`PASS ${name}`);
}

test('an in-flight read is a loading state, not an empty one', () => {
  assert.equal(resolveGuardianPhase({ loading: true, error: null, studentCount: 0 }), 'loading');
});

test('a failed read is an error state, not an empty one', () => {
  assert.equal(
    resolveGuardianPhase({ loading: false, error: 'permission denied for table guardian_links', studentCount: 0 }),
    'error',
  );
});

test('an error outranks stale data so the guardian is told the truth', () => {
  assert.equal(resolveGuardianPhase({ loading: false, error: 'boom', studentCount: 2 }), 'error');
});

test('only a finished, successful read with no students is empty', () => {
  assert.equal(resolveGuardianPhase({ loading: false, error: null, studentCount: 0 }), 'empty');
  assert.equal(resolveGuardianPhase({ loading: false, error: null, studentCount: 1 }), 'ready');
});

test('an empty first read is re-read once before the desk may call it empty', () => {
  assert.equal(shouldRetryEmptyRead({ studentCount: 0, alreadyRetried: false }), true);
  assert.equal(shouldRetryEmptyRead({ studentCount: 0, alreadyRetried: true }), false);
  assert.equal(shouldRetryEmptyRead({ studentCount: 3, alreadyRetried: false }), false);
});

console.log(results.join('\n'));
console.log(`\n${results.length} passed`);
