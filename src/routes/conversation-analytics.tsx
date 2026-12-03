import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { ConversationAnalytics, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/conversation-analytics")({
  head: () => appRouteHead('ניתוח שיחות'),
  component: () => (
    <ProtectedRoute allowGuestDemo><ConversationAnalytics /></ProtectedRoute>
  ),
});
