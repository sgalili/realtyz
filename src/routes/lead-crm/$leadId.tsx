import { createFileRoute } from "@tanstack/react-router";
import { LeadCRM, ProtectedRoute } from "@/app/AppRoutes";

export const Route = createFileRoute("/lead-crm/$leadId")({
  head: () => ({ meta: [{ title: 'TORAFF | כרטיס לקוח ותובנות ריטה' }, { name: 'description', content: 'פרטי הלקוח, היסטוריית שיחות ותובנות ריטה בהרשאות מרחב העבודה.' }, { property: 'og:title', content: 'TORAFF | כרטיס לקוח ותובנות ריטה' }, { property: 'og:description', content: 'פרטי הלקוח, היסטוריית שיחות ותובנות ריטה בהרשאות מרחב העבודה.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  component: () => (
    <ProtectedRoute allowGuestDemo><LeadCRM /></ProtectedRoute>
  ),
});
