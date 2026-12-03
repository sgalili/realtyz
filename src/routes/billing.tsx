import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { Billing, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/billing")({
  head: () => appRouteHead('חיובים'),
  component: () => (
    <ProtectedRoute allowGuestDemo><Billing /></ProtectedRoute>
  ),
});
