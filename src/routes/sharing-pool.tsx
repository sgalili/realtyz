import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { PartnerOnlyRoute, ProtectedRoute, SharingPool } from "@/app/AppRoutes";

export const Route = createFileRoute("/sharing-pool")({
  head: () => appRouteHead('נכסים לשיתוף'),
  component: () => (
    <PartnerOnlyRoute><ProtectedRoute><SharingPool /></ProtectedRoute></PartnerOnlyRoute>
  ),
});
