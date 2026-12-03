import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { CrmProfile, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/crm/profile/$id")({
  head: () => appRouteHead('פרופיל לקוח'),
  component: () => (
    <ProtectedRoute><CrmProfile /></ProtectedRoute>
  ),
});
