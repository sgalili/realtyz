import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { Suspense } from "react";
import { PageLoader, SignDocument } from "@/app/AppRoutes";

export const Route = createFileRoute("/sign/$token")({
  head: () => appRouteHead('חתימה על מסמך'),
  component: () => (
    <Suspense fallback={<PageLoader />}><SignDocument /></Suspense>
  ),
});
