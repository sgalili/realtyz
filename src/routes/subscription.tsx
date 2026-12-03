import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute, SubscriptionManager } from "@/app/AppRoutes";

export const Route = createFileRoute("/subscription")({
  head: () => appRouteHead('מסלול החשבון'),
  component: () => (
    <ProtectedRoute allowGuestDemo><SubscriptionManager /></ProtectedRoute>
  ),
});
