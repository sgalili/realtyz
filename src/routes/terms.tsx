import { createFileRoute } from "@tanstack/react-router";
import { PublicProfileShell } from "@/components/public/PublicProfileShell";
import { Suspense } from "react";
import { PageLoader, Terms } from "@/app/AppRoutes";
import { publicPageHead } from '@/lib/site/seoHead';

export const Route = createFileRoute("/terms")({
  head: () => publicPageHead('/terms'),
  component: () => (
    <PublicProfileShell hero><Suspense fallback={<PageLoader />}><Terms /></Suspense></PublicProfileShell>
  ),
});
