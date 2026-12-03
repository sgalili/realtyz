import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { MassiveImporter, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/massive-import")({
  head: () => appRouteHead('ייבוא רשימות'),
  component: () => (
    <ProtectedRoute allowGuestDemo><MassiveImporter /></ProtectedRoute>
  ),
});
