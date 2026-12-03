import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { Suspense } from "react";
import { PageLoader, TourConfirm } from "@/app/AppRoutes";

export const Route = createFileRoute("/tour-confirm/$token")({
  head: () => appRouteHead('אישור סיור'),
  component: () => (
    <Suspense fallback={<PageLoader />}><TourConfirm /></Suspense>
  ),
});
