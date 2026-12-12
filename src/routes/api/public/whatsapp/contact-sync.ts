import { createFileRoute } from '@tanstack/react-router';
import { handleContactSync } from '@/lib/personalWaContactSync.functions';

export const Route = createFileRoute('/api/public/whatsapp/contact-sync')({
  server: { handlers: { POST: ({ request }) => handleContactSync(request) } },
});