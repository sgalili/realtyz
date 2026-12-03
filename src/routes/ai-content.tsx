import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { AIContentGenerator, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/ai-content")({
  head: () => appRouteHead('יצירת תוכן'),
  component: () => (
    <ProtectedRoute allowGuestDemo><AIContentGenerator /></ProtectedRoute>
  ),
});
