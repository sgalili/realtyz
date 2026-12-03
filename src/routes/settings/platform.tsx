import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { PlatformSettings, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/settings/platform")({
  head: () => appRouteHead('הגדרות מערכת'),
  component: () => (
    <ProtectedRoute><PlatformSettings /></ProtectedRoute>
  ),
});
