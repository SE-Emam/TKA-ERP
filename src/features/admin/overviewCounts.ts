/**
 * A-5: the six exact counters are rendered by the overview page only.
 *
 * Before this module existed the counts effect in AdminWorkspace ran on every
 * admin route, so twelve pages that never display a counter each fired six
 * `count: 'exact'` queries, and returning to the overview fired them again.
 *
 * The counters are now fetched on the overview once per administrator session
 * and reused. The cache is cleared by `invalidateOverviewCounts()` after any
 * write that can change one of the six numbers.
 */

export type OverviewCounts = Record<string, number>;

export type OverviewCountsAction = 'skip' | 'cached' | 'fetch';

let cache: { userId: string; counts: OverviewCounts } | null = null;

export function overviewCountsAction(
  pageId: string | undefined,
  userId: string | undefined,
): OverviewCountsAction {
  if (pageId !== 'overview') return 'skip';
  if (cache && userId && cache.userId === userId) return 'cached';
  return 'fetch';
}

export function readOverviewCounts(): OverviewCounts | null {
  return cache ? cache.counts : null;
}

export function writeOverviewCounts(userId: string, counts: OverviewCounts): void {
  cache = { userId, counts };
}

export function invalidateOverviewCounts(): void {
  cache = null;
}
