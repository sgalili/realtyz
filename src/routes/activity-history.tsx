import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute, PublishingHistory } from "@/app/AppRoutes";

export const Route = createFileRoute("/activity-history")({
  head: () => appRouteHead('היסטוריית פרסומים'),
  component: () => (
    <ProtectedRoute><PublishingHistory /></ProtectedRoute>
  ),
});
