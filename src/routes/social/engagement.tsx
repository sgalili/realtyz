import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { FbEngagement, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/social/engagement")({
  head: () => appRouteHead('ניטור פייסבוק'),
  component: () => (
    <ProtectedRoute><FbEngagement /></ProtectedRoute>
  ),
});
