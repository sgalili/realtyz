import { useUserRole } from '@/hooks/useUserRole';
import { useAuth } from '@/hooks/useAuth';

/** Super Admin-only background reads run only for a confirmed Super Admin and are keyed by the signed-in user. */
export function useSuperAdminGate() {
  const { isSuperAdmin } = useUserRole();
  const { user } = useAuth();
  // This flag comes from the signed-in account's verified role query, not the
  // unrelated workspace owner's loading state. Every endpoint rechecks it.
  return { enabled: isSuperAdmin && !!user, uid: user?.id ?? 'anon' };
}
