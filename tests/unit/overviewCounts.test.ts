import assert from 'node:assert/strict';
import {
  overviewCountsAction,
  readOverviewCounts,
  writeOverviewCounts,
  invalidateOverviewCounts,
} from '../../src/features/admin/overviewCounts.ts';

const ADMIN = 'admin-1';
const COUNTS = { profiles: 6, enrollments: 2, admissions: 2, courses: 7, groups: 1, payments: 0 };
const QUERIES_PER_FETCH = 6;

function walk(pages: string[], userId: string) {
  let fetches = 0;
  for (const page of pages) {
    const action = overviewCountsAction(page, userId);
    if (action === 'fetch') {
      fetches += 1;
      writeOverviewCounts(userId, COUNTS);
    }
    if (action === 'cached') {
      assert.deepEqual(readOverviewCounts(), COUNTS, 'cached counts must equal the fetched counts');
    }
  }
  return fetches;
}

invalidateOverviewCounts();
const navFetches = walk(['overview', 'users', 'overview'], ADMIN);
assert.equal(navFetches, 1);
console.log(`overview->users->overview: ${navFetches} fetch = ${navFetches * QUERIES_PER_FETCH} requests (before: 3 x 6 = 18)`);

invalidateOverviewCounts();
const allPages = ['overview','users','students','admissions','contact-requests','placement','courses','groups','finance','certificates','operations','reports','settings'];
const sweepFetches = walk(allPages, ADMIN);
assert.equal(sweepFetches, 1);
console.log(`sweep of 13 pages: ${sweepFetches} fetch = ${sweepFetches * QUERIES_PER_FETCH} requests (before: 13 x 6 = 78)`);

invalidateOverviewCounts();
walk(['overview'], ADMIN);
invalidateOverviewCounts();
const afterWrite = walk(['overview'], ADMIN);
assert.equal(afterWrite, 1);
console.log('after a counter-changing write: 1 fetch');

invalidateOverviewCounts();
walk(['overview'], ADMIN);
assert.equal(overviewCountsAction('overview', 'admin-2'), 'fetch');
console.log('second administrator: own fetch');

invalidateOverviewCounts();
const nonOverview = allPages.filter((p) => p !== 'overview');
for (const page of nonOverview) {
  assert.equal(overviewCountsAction(page, ADMIN), 'skip');
}
console.log(`${nonOverview.length} non-overview pages: 0 fetches`);

console.log('overviewCounts: all assertions passed');
