import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute, SocialConnect } from "@/app/AppRoutes";

export const Route = createFileRoute("/social-connect")({
  head: () => appRouteHead('חיבור חשבונות חברתיים'),
  component: () => (
    <ProtectedRoute allowGuestDemo><SocialConnect /></ProtectedRoute>
  ),
});
