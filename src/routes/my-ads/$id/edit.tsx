import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { MyAdEditRoute, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/my-ads/$id/edit")({
  head: () => appRouteHead('עריכת מודעה'),
  component: () => (
    <ProtectedRoute><MyAdEditRoute /></ProtectedRoute>
  ),
});
