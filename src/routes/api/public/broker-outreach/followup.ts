import { createFileRoute } from '@tanstack/react-router';
import { handleBrokerFollowupRequest } from '@/lib/brokerOutreach.functions';

export const Route = createFileRoute('/api/public/broker-outreach/followup')({
  server: { handlers: { POST: ({ request }) => handleBrokerFollowupRequest(request) } },
});
