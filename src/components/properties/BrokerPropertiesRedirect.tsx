import type { ReactNode } from 'react';
import { Navigate } from '@/lib/router-compat';
import { useBrokersOnly } from '@/hooks/usePlatformMode';
import { usePublicWorkspace } from '@/components/demo/PublicWorkspaceProvider';
import { useSidebarCounts } from '@/hooks/useSidebarCounts';
import { brokerPropertiesPath } from '@/lib/brokerHome';
import { ToraffLoader } from '@/components/ui/toraff-loader';

/**
 * Broker workspaces have no standalone "my properties" page: properties live in the seller and landlord pages.
 * The old address opens the properties tab that fits the listings: sale only, rent only, or all clients.
 */
export function BrokerPropertiesRedirect({ children }: { children: ReactNode }) {
  const brokersOnly = useBrokersOnly(); const demo = usePublicWorkspace();
  const counts = useSidebarCounts();
  if (demo || !brokersOnly) return <>{children}</>;
  if (counts.isLoading) return <div className="flex min-h-[60vh] items-center justify-center"><ToraffLoader fullPage aria-label="טוענת" /></div>;
  return <Navigate to={brokerPropertiesPath(counts.data)} replace />;
}
