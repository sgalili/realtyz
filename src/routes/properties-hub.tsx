import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { ListingsRoute, PropertiesHub, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/properties-hub")({
  head: () => appRouteHead('מרכז הנכסים'),
  component: () => (
    <ListingsRoute><ProtectedRoute allowGuestDemo><PropertiesHub /></ProtectedRoute></ListingsRoute>
  ),
});
