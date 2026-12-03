import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { ApiSettings, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/api-settings")({
  head: () => appRouteHead('הגדרות שירותים'),
  component: () => (
    <ProtectedRoute allowGuestDemo><ApiSettings /></ProtectedRoute>
  ),
});
