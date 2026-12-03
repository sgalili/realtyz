import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { PublicProfileShell } from "@/components/public/PublicProfileShell";
import { Suspense } from "react";
import { CommunityOfficePage, PageLoader } from "@/app/AppRoutes";

export const Route = createFileRoute("/agency/$userId")({
  head: () => appRouteHead('פרופיל משרד'),
  component: () => (
    <PublicProfileShell><Suspense fallback={<PageLoader />}><CommunityOfficePage /></Suspense></PublicProfileShell>
  ),
});
