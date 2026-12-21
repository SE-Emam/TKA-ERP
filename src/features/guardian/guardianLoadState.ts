/**
 * Load state for the guardian desk (QA defect D-T11).
 *
 * The desk used to render its "no linked students" panel whenever the student
 * array was empty - before the first read had resolved and after a failed one -
 * and it rendered the error panel *below* that empty panel. A guardian whose
 * link was active on the server was therefore told, on every full page load,
 * that no student was linked. These two functions decide what the desk is
 * allowed to say, and when an empty first read deserves a second look.
 */

export type GuardianPhase = 'loading' | 'error' | 'empty' | 'ready';

export interface GuardianLoadState {
  /** A read is in flight (first load or an explicit retry). */
  loading: boolean;
  /** The last read failed; the message is shown to the guardian. */
  error: string | null;
  /** How many linked students the last successful read returned. */
  studentCount: number;
}

/**
 * Only a finished, successful read with no students may say there is no linked
 * student. Loading and failure are their own states, never an empty one.
 */
export function resolveGuardianPhase(state: GuardianLoadState): GuardianPhase {
  if (state.loading) return 'loading';
  if (state.error) return 'error';
  if (state.studentCount === 0) return 'empty';
  return 'ready';
}

/**
 * An empty first read with no error is exactly the shape the false empty took.
 * The desk re-reads once, after the auth client has reported its session,
 * before it is allowed to tell a guardian that no student is linked.
 */
export function shouldRetryEmptyRead(input: {
  studentCount: number;
  alreadyRetried: boolean;
}): boolean {
  return input.studentCount === 0 && !input.alreadyRetried;
}
