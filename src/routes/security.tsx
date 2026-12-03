import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute, SecurityDashboard } from "@/app/AppRoutes";

export const Route = createFileRoute("/security")({
  head: () => appRouteHead('אבטחת החשבון'),
  component: () => (
    <ProtectedRoute allowGuestDemo><SecurityDashboard /></ProtectedRoute>
  ),
});
