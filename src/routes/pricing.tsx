import { createFileRoute } from "@tanstack/react-router";
import { Navigate } from "@/lib/router-compat";
import { useBrokersOnly } from '@/hooks/usePlatformMode';
import { BrokersPricing } from '@/components/legal/BrokersOnlyLegal';
import { PublicProfileShell } from '@/components/public/PublicProfileShell';
import { publicPageHead } from '@/lib/site/seoHead';

export const Route = createFileRoute("/pricing")({
  head: () => publicPageHead('/pricing'),
  component: PricingPage,
});

function PricingPage() {
  return useBrokersOnly() ? <PublicProfileShell hero><BrokersPricing /></PublicProfileShell> : <Navigate to="/wallet" replace />;
}
