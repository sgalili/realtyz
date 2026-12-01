import { createFileRoute } from '@tanstack/react-router';
import { handleBrokerOutreachRecoveryRequest } from '@/lib/brokerOutreach.functions';

export const Route = createFileRoute('/api/public/broker-outreach/recovery')({
  server: { handlers: { POST: ({ request }) => handleBrokerOutreachRecoveryRequest(request) } },
});