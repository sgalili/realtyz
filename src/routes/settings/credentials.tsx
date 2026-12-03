import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { PlatformCredentials, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/settings/credentials")({
  head: () => appRouteHead('פרטי שירותים'),
  component: () => (
    <ProtectedRoute><PlatformCredentials /></ProtectedRoute>
  ),
});
