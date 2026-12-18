import type { ReactNode } from 'react';
import { Navigate } from '@/lib/router-compat';
import { usePropertyPageAccess } from '@/hooks/usePropertyPageAccess';
import { useBrokersOnly } from '@/hooks/usePlatformMode';
import { usePublicWorkspace } from '@/components/demo/PublicWorkspaceProvider';

/** Broker workspaces manage properties inside seller/landlord cards, so the standalone page opens the properties tab of all clients. */
export function BrokerPropertiesRedirect({ children }: { children: ReactNode }) {
  const access = usePropertyPageAccess(); const brokersOnly = useBrokersOnly(); const demo = usePublicWorkspace();
  if (!demo && brokersOnly && !access.loading && access.properties) return <Navigate to="/clients/all?view=properties" replace />;
  return <>{children}</>;
}
