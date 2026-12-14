import { publicPageHead } from '@/lib/site/seoHead';
import { createFileRoute } from "@tanstack/react-router";
import { Suspense } from "react";
import { Landing, PageLoader } from "@/app/AppRoutes";

export const Route = createFileRoute("/landing")({
  head: () => publicPageHead('/landing'),
  component: () => (
    <Suspense fallback={<PageLoader />}><Landing /></Suspense>
  ),
});
