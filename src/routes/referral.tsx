import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { PartnerNetwork, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/referral")({
  head: () => appRouteHead('הזמן חברים'),
  component: () => (
    <ProtectedRoute><PartnerNetwork /></ProtectedRoute>
  ),
});
