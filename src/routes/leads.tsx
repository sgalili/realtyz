import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { LeadCRM, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/leads")({
  head: () => appRouteHead('ניהול לקוחות'),
  component: () => (
    <ProtectedRoute allowGuestDemo><LeadCRM /></ProtectedRoute>
  ),
});
