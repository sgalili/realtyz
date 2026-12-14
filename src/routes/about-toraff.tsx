import { createFileRoute } from "@tanstack/react-router";
import { PublicProfileShell } from "@/components/public/PublicProfileShell";
import { Suspense } from "react";
import { AboutToraff, PageLoader } from "@/app/AppRoutes";
import { publicPageHead } from '@/lib/site/seoHead';

export const Route = createFileRoute("/about-toraff")({
  head: () => publicPageHead('/about-toraff', '/what-is-toraff'),
  component: () => (
    <PublicProfileShell hero><Suspense fallback={<PageLoader />}><AboutToraff /></Suspense></PublicProfileShell>
  ),
});
