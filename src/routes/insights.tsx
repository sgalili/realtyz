import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { PerformanceInsights, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/insights")({
  head: () => appRouteHead('תובנות עסקיות'),
  component: () => (
    <ProtectedRoute allowGuestDemo><PerformanceInsights /></ProtectedRoute>
  ),
});
