// Unit tests for the runtime robots directive.
// Owner decision 2026-12-17: a hidden programme page is reachable but out of
// the index, and an authenticated workspace is out of the index and not
// followed.
// Run with: node --experimental-strip-types tests/unit/robots.test.ts
import assert from 'node:assert/strict';
import { robotsDirective } from '../../src/lib/robots.ts';

const results: string[] = [];
function test(name: string, fn: () => void) {
  fn();
  results.push(`PASS ${name}`);
}

test('an ordinary public page is indexed and followed', () => {
  assert.equal(robotsDirective({ privateRoute: false, hidden: false }), 'index, follow');
});

test('a hidden programme page is not indexed but stays followable', () => {
  assert.equal(robotsDirective({ privateRoute: false, hidden: true }), 'noindex, follow');
});

test('an authenticated workspace is not indexed and not followed', () => {
  assert.equal(robotsDirective({ privateRoute: true, hidden: false }), 'noindex, nofollow');
});

test('the not-found screen is not indexed and not followed', () => {
  // It says an address is not there, so it must not be offered to an index and
  // there is nothing under it to follow (owner instruction, 2026-12-21).
  assert.equal(robotsDirective({ privateRoute: false, hidden: false, notFound: true }), 'noindex, nofollow');
});

test('a private route wins over a hidden page', () => {
  assert.equal(robotsDirective({ privateRoute: true, hidden: true }), 'noindex, nofollow');
});

console.log(results.join('\n'));
console.log(`\n${results.length} unit cases PASSED`);
