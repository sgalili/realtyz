import { createFileRoute } from '@tanstack/react-router';
import { handleBrokerContinueTick } from '@/lib/brokerOutreach.functions';

// Called by the scheduler: Rita continues every invited broker's conversation that went quiet inside the open window.
export const Route = createFileRoute('/api/public/broker-outreach/continue')({
  server: { handlers: { POST: ({ request }) => handleBrokerContinueTick(request) } },
});
