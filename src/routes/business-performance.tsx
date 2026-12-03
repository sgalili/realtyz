import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { BusinessPerformance, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/business-performance")({
  head: () => appRouteHead('ביצועי המשרד'),
  component: () => (
    <ProtectedRoute><BusinessPerformance /></ProtectedRoute>
  ),
});
