import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { KnowledgeBase, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/knowledge")({
  head: () => appRouteHead('ספריית ידע'),
  component: () => (
    <ProtectedRoute allowGuestDemo><KnowledgeBase /></ProtectedRoute>
  ),
});
