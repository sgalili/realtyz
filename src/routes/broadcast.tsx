import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { Broadcast, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/broadcast")({
  head: () => appRouteHead('הודעות מרוכזות'),
  component: () => (
    <ProtectedRoute><Broadcast /></ProtectedRoute>
  ),
});
