import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { OmnichannelInbox, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/communication")({
  head: () => appRouteHead('מרכז תקשורת'),
  component: () => (
    <ProtectedRoute allowGuestDemo><OmnichannelInbox /></ProtectedRoute>
  ),
});
