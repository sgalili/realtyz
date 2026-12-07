import { createFileRoute } from "@tanstack/react-router";
import { LeadCRM, ProtectedRoute } from "@/app/AppRoutes";

const title = 'TORAFF | משכירים';
const description = 'כרטיסי משכירים בלבד במרחב העבודה שלך: חיפוש, סינון, מונים ופעולות.';
export const Route = createFileRoute("/clients/landlords")({
  head: () => ({ meta: [{ title }, { name: 'description', content: description }, { property: 'og:title', content: title }, { property: 'og:description', content: description }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  component: () => (
    <ProtectedRoute><LeadCRM key="landlord" lockedKind="landlord" /></ProtectedRoute>
  ),
});
