import { appRouteHead } from '@/lib/appRouteHead';
import { createFileRoute } from "@tanstack/react-router";
import { ResetPassword } from "@/app/AppRoutes";

export const Route = createFileRoute("/reset-password")({
  head: () => appRouteHead('איפוס סיסמה'),
  component: () => <ResetPassword />,
});
