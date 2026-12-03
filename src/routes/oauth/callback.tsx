import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { Suspense } from "react";
import { OAuthCallback, PageLoader } from "@/app/AppRoutes";

export const Route = createFileRoute("/oauth/callback")({
  head: () => appRouteHead('השלמת חיבור לחשבון'),
  component: () => (
    <Suspense fallback={<PageLoader />}><OAuthCallback /></Suspense>
  ),
});
