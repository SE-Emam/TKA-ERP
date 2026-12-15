import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase/client';
import { devPreviewRole, devPreviewSession } from '../../lib/devPreview';

export type AppRole = 'admin' | 'supervisor' | 'trainer' | 'guardian' | 'student';

const ROLE_PRIORITY: AppRole[] = ['admin', 'supervisor', 'trainer', 'guardian', 'student'];

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  userRole: string | null;
  role: string | null;
  userRoles: string[];
  displayName: string | null;
  loading: boolean;
  configured: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null; role: string | null; userRole: string | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [userRoles, setUserRoles] = useState<string[]>([]);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function loadUserData(userId: string) {
    if (!supabase) return { role: null, roles: [], displayName: null };
    try {
      const [rolesRes, profileRes] = await Promise.all([
        supabase
          .from('user_roles')
          .select('role')
          .eq('user_id', userId)
          .is('revoked_at', null),
        supabase
          .from('profiles')
          .select('display_name')
          .eq('id', userId)
          .maybeSingle(),
      ]);

      const fetchedRoles = (rolesRes.data ?? []).map((r) => r.role as string);
      let primaryRole: string | null = null;
      for (const priority of ROLE_PRIORITY) {
        if (fetchedRoles.includes(priority)) {
          primaryRole = priority;
          break;
        }
      }
      if (!primaryRole && fetchedRoles.length > 0) {
        primaryRole = fetchedRoles[0];
      }

      const fetchedName = profileRes.data?.display_name ?? null;
      // A failed role/profile read must not silently look like "no access":
      // surface it so a signed-in user with a broken session is not mistaken
      // for a visitor with no roles.
      if (rolesRes.error || profileRes.error) {
        console.error(
          'auth: role or profile lookup failed',
          rolesRes.error?.message ?? profileRes.error?.message,
        );
      }
      setUserRole(primaryRole);
      setUserRoles(fetchedRoles);
      setDisplayName(fetchedName);
      return { role: primaryRole, roles: fetchedRoles, displayName: fetchedName };
    } catch (error) {
      // Only reachable when the client itself throws (network/DNS); logging the
      // reason prevents a silent "no role" screen with no diagnosis.
      console.error('auth: user data load failed', error instanceof Error ? error.message : String(error));
      setUserRole(null);
      setUserRoles([]);
      setDisplayName(null);
      return { role: null, roles: [], displayName: null };
    }
  }

  useEffect(() => {
    // Development-only preview (src/lib/devPreview.ts): ?preview=<role> in a
    // DEV build opens the protected workspace pages for styling and QA work
    // without a backend. It is inert in production builds and writes nothing.
    const previewRole = devPreviewRole();
    if (previewRole) {
      setSession(devPreviewSession(previewRole) as unknown as Session);
      setUserRole(previewRole);
      setLoading(false);
      return;
    }
    if (!supabase) {
      setLoading(false);
      return;
    }
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      if (data.session?.user) {
        await loadUserData(data.session.user.id);
      }
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange(async (_event, next) => {
      setSession(next);
      if (next?.user) {
        await loadUserData(next.user.id);
      } else {
        setUserRole(null);
        setUserRoles([]);
        setDisplayName(null);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    session,
    user: session?.user ?? null,
    userRole,
    role: userRole,
    userRoles,
    displayName,
    loading,
    configured: Boolean(supabase),
    signIn: async (email, password) => {
      if (!supabase) return { error: 'تسجيل الدخول غير متاح حاليًا، برجاء التواصل معنا عبر واتساب.', role: null, userRole: null };
      try {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) return { error: error.message, role: null, userRole: null };
        let fetchedRole: string | null = null;
        if (data?.user) {
          const res = await loadUserData(data.user.id);
          fetchedRole = res.role;
        }
        return { error: null, role: fetchedRole, userRole: fetchedRole };
      } catch (thrown) {
        // A network failure reaches this point as a thrown TypeError (for
        // example "Failed to fetch" when the backend host does not resolve).
        // It must be reported as a normal error result, never as an unhandled
        // rejection that leaves the form spinning.
        const message = thrown instanceof Error ? thrown.message : String(thrown);
        return { error: message, role: null, userRole: null };
      }
    },
    signOut: async () => {
      setSession(null);
      setUserRole(null);
      setUserRoles([]);
      setDisplayName(null);
      if (supabase) await supabase.auth.signOut();
    },
  }), [session, userRole, userRoles, displayName, loading]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const v = useContext(AuthContext);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}
