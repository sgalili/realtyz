import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute, SystemHealth } from "@/app/AppRoutes";

export const Route = createFileRoute("/settings/system-health")({
  head: () => appRouteHead('מצב השירותים'),
  component: () => (
    <ProtectedRoute><SystemHealth /></ProtectedRoute>
  ),
});
