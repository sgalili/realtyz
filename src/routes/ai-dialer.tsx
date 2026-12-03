import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { AiDialer, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/ai-dialer")({
  head: () => appRouteHead('שיחות ריטה'),
  component: () => (
    <ProtectedRoute><AiDialer /></ProtectedRoute>
  ),
});
