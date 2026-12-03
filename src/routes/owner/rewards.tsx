import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { OwnerRewards, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/owner/rewards")({
  head: () => appRouteHead('תגמולי בעלי נכסים'),
  component: () => (
    <ProtectedRoute><OwnerRewards /></ProtectedRoute>
  ),
});
