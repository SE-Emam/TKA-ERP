import type { AppRole } from '../features/auth/AuthProvider';

/**
 * Development-only preview switch.
 *
 * Purpose: while the site is in development, the protected workspaces can be
 * opened and styled without a live backend. Appending ?preview=<role> to the
 * URL provides a synthetic session so the page renders.
 *
 * Hard limits (documented in 20-agent-execution-ledger.md):
 * - It exists only in a DEV build. import.meta.env.DEV is false in every
 *   production build, so the switch cannot ship.
 * - It never writes to the database: there is no backend call behind it.
 * - Every surface that uses it must state on screen that the data is
 *   synthetic ("وضع المعاينة للتطوير").
 * - It is not authentication and grants nothing; the real role assignment
 *   stays in the database (user_roles) as designed.
 */

const PREVIEW_ROLES: AppRole[] = ['student', 'guardian', 'trainer', 'supervisor', 'admin'];

export const DEV_PREVIEW_QUERY_PARAM = 'preview';

/** A fixed identifier that cannot collide with the seeded test accounts
 * (aaaaaaaa-…0001 …0005) used by the live workspace matrix. */
export const DEV_PREVIEW_USER_ID = 'aaaaaaaa-0000-0000-0000-000000000099';

export function devPreviewRole(): AppRole | null {
  if (!import.meta.env.DEV) return null;
  const value = new URLSearchParams(window.location.search).get(DEV_PREVIEW_QUERY_PARAM);
  return PREVIEW_ROLES.includes(value as AppRole) ? (value as AppRole) : null;
}

/**
 * A minimal synthetic session. Only the fields the UI reads (user.id,
 * user.email) are present; the cast is deliberate and scoped here.
 */
export function devPreviewSession(role: AppRole): {
  user: { id: string; email: string };
} {
  return {
    user: {
      id: DEV_PREVIEW_USER_ID,
      email: `dev-preview.${role}@localhost`,
    },
  } as unknown as { user: { id: string; email: string } };
}
