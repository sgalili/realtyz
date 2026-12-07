import { createFileRoute } from "@tanstack/react-router";
import { LeadCRM, ProtectedRoute } from "@/app/AppRoutes";

const title = 'TORAFF | שוכרים';
const description = 'כרטיסי שוכרים בלבד במרחב העבודה שלך: חיפוש, סינון, מונים ופעולות.';
export const Route = createFileRoute("/clients/renters")({
  head: () => ({ meta: [{ title }, { name: 'description', content: description }, { property: 'og:title', content: title }, { property: 'og:description', content: description }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  component: () => (
    <ProtectedRoute><LeadCRM key="renter" lockedKind="renter" /></ProtectedRoute>
  ),
});
