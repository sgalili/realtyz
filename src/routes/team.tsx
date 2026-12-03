import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute, Team } from "@/app/AppRoutes";

export const Route = createFileRoute("/team")({
  head: () => appRouteHead('צוות המשרד'),
  component: () => (
    <ProtectedRoute><Team /></ProtectedRoute>
  ),
});
