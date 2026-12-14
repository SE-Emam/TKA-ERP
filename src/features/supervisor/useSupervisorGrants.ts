import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase/client';
import { useAuth } from '../auth/AuthProvider';

export interface SupervisorGrantRow {
  id: string;
  permission_key: string;
  scope_type: string;
  scope_id: string | null;
  granted_at: string;
}

export interface GrantScope {
  type: string;
  id?: string | null;
}

/**
 * Reads the signed-in supervisor's active grants so the desk can show only
 * the tools the admin granted. This is a UI convenience only: the database
 * (RLS + RPC checks) remains the source of truth and rejects anything outside
 * the grant scope.
 */
export function useSupervisorGrants() {
  const { user, userRole, userRoles } = useAuth();
  const isAdmin = userRole === 'admin' || (userRoles ?? []).includes('admin');

  const [grants, setGrants] = useState<SupervisorGrantRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!supabase || !user) {
      setGrants([]);
      setLoading(false);
      return;
    }
    if (isAdmin) {
      setGrants([]);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const { data, error: grantsError } = await supabase
        .from('supervisor_grants')
        .select('id, permission_key, scope_type, scope_id, granted_at')
        .eq('supervisor_id', user.id)
        .is('revoked_at', null)
        .order('granted_at', { ascending: false });

      if (grantsError) throw grantsError;
      setGrants((data ?? []) as SupervisorGrantRow[]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
      setGrants([]);
    } finally {
      setLoading(false);
    }
  }, [user, isAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  const has = useCallback(
    (permissionKey: string, scope?: GrantScope): boolean => {
      if (isAdmin) return true;
      return grants.some((grant) => {
        if (grant.permission_key !== permissionKey) return false;
        if (!scope) return true;
        if (grant.scope_type === 'all') return true;
        if (grant.scope_type !== scope.type) return false;
        if (scope.id == null) return true;
        return grant.scope_id === scope.id;
      });
    },
    [grants, isAdmin],
  );

  const scopeTypesFor = useCallback(
    (permissionKey: string): string[] =>
      Array.from(
        new Set(
          grants
            .filter((grant) => grant.permission_key === permissionKey)
            .map((grant) => grant.scope_type),
        ),
      ),
    [grants],
  );

  return useMemo(
    () => ({ grants, loading, error, isAdmin, has, scopeTypesFor, reload: load }),
    [grants, loading, error, isAdmin, has, scopeTypesFor, load],
  );
}
