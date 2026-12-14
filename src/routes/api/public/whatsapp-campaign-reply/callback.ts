import { createFileRoute } from '@tanstack/react-router';
import { handleCampaignReply } from '@/lib/campaignReplies.server';

export const Route = createFileRoute('/api/public/whatsapp-campaign-reply/callback')({ server: { handlers: { POST: ({ request }) => handleCampaignReply(request) } } });
