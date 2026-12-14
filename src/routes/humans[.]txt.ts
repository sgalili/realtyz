import { createFileRoute } from '@tanstack/react-router';
import { humansTxt, textResponse } from '@/lib/site/machineContent';

export const Route = createFileRoute('/humans.txt')({
  server: { handlers: { GET: async () => textResponse(humansTxt(), 'text/plain') } },
});
