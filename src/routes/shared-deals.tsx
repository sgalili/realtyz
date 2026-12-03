import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute, SharedDeals } from "@/app/AppRoutes";

export const Route = createFileRoute("/shared-deals")({
  head: () => appRouteHead('עסקאות משותפות'),
  component: () => (
    <ProtectedRoute><SharedDeals /></ProtectedRoute>
  ),
});
