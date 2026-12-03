import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { ListingsRoute, PropertyDetail, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/properties/$id")({
  head: () => appRouteHead('פרטי הנכס'),
  component: () => (
    <ListingsRoute><ProtectedRoute allowGuestDemo><PropertyDetail /></ProtectedRoute></ListingsRoute>
  ),
});
