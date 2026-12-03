import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { Suspense } from "react";
import { DynamicQrRedirect, PageLoader } from "@/app/AppRoutes";

export const Route = createFileRoute("/go/$codeId")({
  head: () => appRouteHead('קישור אישי'),
  component: () => (
    <Suspense fallback={<PageLoader />}><DynamicQrRedirect key={window.location.pathname} /></Suspense>
  ),
});
