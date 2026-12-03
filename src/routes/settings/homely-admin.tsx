import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { HomelyAdmin, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/settings/homely-admin")({
  head: () => appRouteHead('ניהול חיבור Homely'),
  component: () => (
    <ProtectedRoute><HomelyAdmin /></ProtectedRoute>
  ),
});
