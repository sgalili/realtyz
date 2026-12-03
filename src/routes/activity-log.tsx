import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { ActivityLog, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/activity-log")({
  head: () => appRouteHead('יומן פעילות'),
  component: () => (
    <ProtectedRoute allowGuestDemo><ActivityLog /></ProtectedRoute>
  ),
});
