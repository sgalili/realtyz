import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute, WhiteLabelSettings } from "@/app/AppRoutes";

export const Route = createFileRoute("/settings/branding")({
  head: () => appRouteHead('מיתוג המשרד'),
  component: () => (
    <ProtectedRoute><WhiteLabelSettings /></ProtectedRoute>
  ),
});
