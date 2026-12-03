import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { Mailbox, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/mailbox")({
  head: () => appRouteHead('תיבת דואר'),
  component: () => (
    <ProtectedRoute><Mailbox /></ProtectedRoute>
  ),
});
