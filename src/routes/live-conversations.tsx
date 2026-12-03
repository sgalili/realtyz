import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { LiveConversations, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/live-conversations")({
  head: () => appRouteHead('שיחות פעילות'),
  component: () => (
    <ProtectedRoute allowGuestDemo><LiveConversations /></ProtectedRoute>
  ),
});
