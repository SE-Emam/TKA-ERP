/**
 * Login attempt pacing for the sign-in form.
 *
 * What this is: a courtesy control in the visitor's browser. After repeated
 * failures the form waits a little longer before it will send again, and after
 * five it waits thirty seconds, growing to five minutes. A real user who
 * mistypes is delayed for a few seconds and never locked out permanently: the
 * counter clears on a successful sign-in, and it also clears itself after
 * fifteen quiet minutes.
 *
 * What this is not: a security control. Anyone can clear localStorage, reload in
 * a private window or call the auth endpoint directly, so the real rate limit is
 * the one Supabase Auth applies on the server, plus the lockout duration set in
 * the project. This module only keeps an honest visitor from hammering the form,
 * and gives a visible, readable state instead of a silent pause.
 *
 * Pure and storage-free at heart, so the unit test can drive it with a fake
 * clock and a fake storage object.
 */

export const STORAGE_KEY = 'tka.login.attempts';
/** Quiet period after which an old run of failures stops counting. */
export const RESET_AFTER_MS = 15 * 60 * 1000;
/** Consecutive failures before the first cooldown lock. */
export const COOLDOWN_AFTER_FAILURES = 5;
/** Longest single wait, so nobody is ever locked out for long. */
export const MAX_WAIT_MS = 5 * 60 * 1000;
/** Failures kept on record; beyond this the count stops growing. */
const MAX_TRACKED_FAILURES = 12;

export interface AttemptState {
  failures: number;
  lastFailureAt: number;
  /** End of the short delay that follows a failure. */
  delayUntil: number;
  /** End of a cooldown lock, or 0 when there is none. */
  cooldownUntil: number;
}

export function emptyAttemptState(): AttemptState {
  return { failures: 0, lastFailureAt: 0, delayUntil: 0, cooldownUntil: 0 };
}

/** The pause that follows the Nth consecutive failure. */
export function progressiveDelayMs(failures: number): number {
  if (failures <= 2) return 0;
  if (failures === 3) return 1_000;
  if (failures === 4) return 2_000;
  if (failures === 5) return 4_000;
  if (failures === 6) return 8_000;
  return 15_000;
}

/** The cooldown lock after the Nth consecutive failure, capped. */
export function cooldownMs(failures: number): number {
  if (failures < COOLDOWN_AFTER_FAILURES) return 0;
  if (failures === 5) return 30_000;
  if (failures === 6) return 60_000;
  if (failures === 7) return 120_000;
  return MAX_WAIT_MS;
}

/** Records one failure and returns the state the form should honour. */
export function registerFailure(state: AttemptState, now: number): AttemptState {
  const failures = Math.min(state.failures + 1, MAX_TRACKED_FAILURES);
  return {
    failures,
    lastFailureAt: now,
    delayUntil: now + progressiveDelayMs(failures),
    cooldownUntil: now + cooldownMs(failures),
  };
}

/** Clears the record after a successful sign-in. */
export function registerSuccess(): AttemptState {
  return emptyAttemptState();
}

/** How long the form must still wait, in milliseconds. */
export function waitRemainingMs(state: AttemptState, now: number): number {
  if (state.failures === 0) return 0;
  // A run of failures that went quiet for fifteen minutes stops counting.
  if (state.lastFailureAt && now - state.lastFailureAt > RESET_AFTER_MS) return 0;
  return Math.max(0, Math.max(state.delayUntil, state.cooldownUntil) - now);
}

export type AttemptNotice = 'none' | 'waiting' | 'locked';

export interface AttemptView {
  notice: AttemptNotice;
  /** Whole seconds still to wait, rounded up. */
  seconds: number;
  failures: number;
}

/** What the form should show, given the state and the clock. */
export function describeAttempts(state: AttemptState, now: number): AttemptView {
  const remaining = waitRemainingMs(state, now);
  if (remaining <= 0) {
    return { notice: state.failures >= 3 ? 'waiting' : 'none', seconds: 0, failures: state.failures };
  }
  return {
    notice: state.cooldownUntil > now ? 'locked' : 'waiting',
    seconds: Math.ceil(remaining / 1000),
    failures: state.failures,
  };
}

interface MinimalStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Reads the stored state, ignoring anything malformed or expired. */
export function readAttemptState(storage: MinimalStorage | null, now: number): AttemptState {
  if (!storage) return emptyAttemptState();
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return emptyAttemptState();
    const parsed = JSON.parse(raw) as Partial<AttemptState>;
    const state: AttemptState = {
      failures: Number.isFinite(parsed.failures) ? Math.max(0, Number(parsed.failures)) : 0,
      lastFailureAt: Number.isFinite(parsed.lastFailureAt) ? Number(parsed.lastFailureAt) : 0,
      delayUntil: Number.isFinite(parsed.delayUntil) ? Number(parsed.delayUntil) : 0,
      cooldownUntil: Number.isFinite(parsed.cooldownUntil) ? Number(parsed.cooldownUntil) : 0,
    };
    if (state.failures === 0) return emptyAttemptState();
    if (state.lastFailureAt && now - state.lastFailureAt > RESET_AFTER_MS) return emptyAttemptState();
    // A stored timestamp is a value this module wrote, but it lives where a
    // visitor or an extension can edit it. Clamping both ends to the maximum
    // wait means a forged far-future value cannot lock a real visitor out.
    const ceiling = (state.lastFailureAt || now) + MAX_WAIT_MS;
    state.delayUntil = Math.min(Math.max(state.delayUntil, 0), ceiling);
    state.cooldownUntil = Math.min(Math.max(state.cooldownUntil, 0), ceiling);
    return state;
  } catch {
    return emptyAttemptState();
  }
}

export function writeAttemptState(storage: MinimalStorage | null, state: AttemptState): void {
  if (!storage) return;
  try {
    if (state.failures === 0) {
      storage.removeItem(STORAGE_KEY);
      return;
    }
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Blocked storage (private mode, quota): the form still works, it just
    // cannot remember the count across a reload.
  }
}
