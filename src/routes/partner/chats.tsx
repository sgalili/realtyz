import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { PartnerChats, PartnerOnlyRoute, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/partner/chats")({
  head: () => appRouteHead('שיחות שותפים'),
  component: () => (
    <ProtectedRoute><PartnerOnlyRoute><PartnerChats /></PartnerOnlyRoute></ProtectedRoute>
  ),
});
