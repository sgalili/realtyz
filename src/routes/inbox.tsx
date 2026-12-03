import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { OmnichannelInbox, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/inbox")({
  head: () => appRouteHead('צ׳אטים'),
  component: () => (
    <ProtectedRoute allowGuestDemo><OmnichannelInbox /></ProtectedRoute>
  ),
});
