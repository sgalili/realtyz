import { createFileRoute } from "@tanstack/react-router";
import { RootRoute } from "@/app/AppRoutes";
import { publicPageHead } from "@/lib/site/seoHead";

export const Route = createFileRoute("/")({
  head: () => publicPageHead('/'),
  component: () => <RootRoute />,
});
