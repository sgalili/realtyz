import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { Suspense } from "react";
import { PageLoader, ShortLinkRedirect } from "@/app/AppRoutes";

export const Route = createFileRoute("/r/$slug")({
  head: () => appRouteHead('מעבר לקישור משותף'),
  component: () => (
    <Suspense fallback={<PageLoader />}><ShortLinkRedirect /></Suspense>
  ),
});
