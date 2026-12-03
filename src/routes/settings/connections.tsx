import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { ConnectionSettings, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/settings/connections")({
  head: () => appRouteHead('חיבורים'),
  component: () => (
    <ProtectedRoute allowGuestDemo><ConnectionSettings /></ProtectedRoute>
  ),
});
