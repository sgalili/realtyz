import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { PrivacyDashboard, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/privacy")({
  head: () => appRouteHead('ניהול פרטיות'),
  component: () => (
    <ProtectedRoute><PrivacyDashboard /></ProtectedRoute>
  ),
});
