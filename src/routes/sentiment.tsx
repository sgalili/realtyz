import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute, SentimentDashboard } from "@/app/AppRoutes";

export const Route = createFileRoute("/sentiment")({
  head: () => appRouteHead('תובנות מהשיחות'),
  component: () => (
    <ProtectedRoute allowGuestDemo><SentimentDashboard /></ProtectedRoute>
  ),
});
