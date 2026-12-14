import { createFileRoute } from "@tanstack/react-router";
import { PublicProfileShell } from "@/components/public/PublicProfileShell";
import { Suspense } from "react";
import { PageLoader, PrivacyPolicy } from "@/app/AppRoutes";
import { publicPageHead } from '@/lib/site/seoHead';

export const Route = createFileRoute("/privacy-policy")({
  head: () => publicPageHead('/privacy-policy'),
  component: () => (
    <PublicProfileShell hero><Suspense fallback={<PageLoader />}><PrivacyPolicy /></Suspense></PublicProfileShell>
  ),
});
