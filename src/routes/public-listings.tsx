import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { RootRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/public-listings")({
  head: () => appRouteHead('לוח הנכסים'),
  component: () => <RootRoute />,
});
