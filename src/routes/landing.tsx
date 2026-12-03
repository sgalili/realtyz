import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { Suspense } from "react";
import { Landing, PageLoader } from "@/app/AppRoutes";

export const Route = createFileRoute("/landing")({
  head: () => appRouteHead('היכרות עם המערכת'),
  component: () => (
    <Suspense fallback={<PageLoader />}><Landing /></Suspense>
  ),
});
