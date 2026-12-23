import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { PartnerContacts, PartnerOnlyRoute, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/partner/contacts")({
  head: () => appRouteHead('לקוחות לשותפים'),
  component: () => (
    <ProtectedRoute><PartnerOnlyRoute><PartnerContacts /></PartnerOnlyRoute></ProtectedRoute>
  ),
});
