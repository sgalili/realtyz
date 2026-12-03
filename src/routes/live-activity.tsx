import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { LiveActivity, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/live-activity")({
  head: () => appRouteHead('פעילות בזמן אמת'),
  component: () => (
    <ProtectedRoute allowGuestDemo><LiveActivity /></ProtectedRoute>
  ),
});
