import { createFileRoute } from '@tanstack/react-router';
import { handlePersonalWaTick } from '@/lib/personalWhatsAppCampaign.functions';

export const Route = createFileRoute('/api/public/campaigns/personal-whatsapp-tick')({
  server: { handlers: { POST: ({ request }) => handlePersonalWaTick(request) } },
});