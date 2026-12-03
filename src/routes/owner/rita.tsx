import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { OwnerRita, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/owner/rita")({
  head: () => appRouteHead('ריטה לבעלי נכסים'),
  component: () => (
    <ProtectedRoute><OwnerRita /></ProtectedRoute>
  ),
});
