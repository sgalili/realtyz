import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { KnowledgeBase, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/strategy-bank")({
  head: () => appRouteHead('ספריית אסטרטגיות'),
  component: () => (
    <ProtectedRoute allowGuestDemo><KnowledgeBase /></ProtectedRoute>
  ),
});
