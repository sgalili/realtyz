import { createFileRoute } from "@tanstack/react-router";
import { LeadCRM, ProtectedRoute } from "@/app/AppRoutes";

const title = 'TORAFF | כל הלקוחות';
const description = 'כל כרטיסי הלקוחות במרחב העבודה שלך ברשימה אחת: חיפוש, סינון, מיון ופעולות.';
export const Route = createFileRoute("/clients/all")({
  head: () => ({ meta: [{ title }, { name: 'description', content: description }, { property: 'og:title', content: title }, { property: 'og:description', content: description }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  component: () => (
    <ProtectedRoute><LeadCRM key="all-clients" allClients /></ProtectedRoute>
  ),
});
