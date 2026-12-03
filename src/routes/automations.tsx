import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { AutomationStudioPage, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/automations")({
  head: () => appRouteHead('אוטומציות'),
  component: () => (
    <ProtectedRoute allowGuestDemo><AutomationStudioPage /></ProtectedRoute>
  ),
});
