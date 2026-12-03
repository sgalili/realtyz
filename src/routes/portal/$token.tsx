import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { Suspense } from "react";
import { ClientPortal, PageLoader } from "@/app/AppRoutes";

export const Route = createFileRoute("/portal/$token")({
  head: () => appRouteHead('האזור האישי ללקוח'),
  component: () => (
    <Suspense fallback={<PageLoader />}><ClientPortal /></Suspense>
  ),
});
