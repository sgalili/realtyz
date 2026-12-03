import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { OwnerLeads, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/owner/leads")({
  head: () => appRouteHead('פניות לבעלי נכסים'),
  component: () => (
    <ProtectedRoute><OwnerLeads /></ProtectedRoute>
  ),
});
