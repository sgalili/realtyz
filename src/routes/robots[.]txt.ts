import { createFileRoute } from '@tanstack/react-router';
import { robotsTxt, textResponse } from '@/lib/site/machineContent';

export const Route = createFileRoute('/robots.txt')({
  server: { handlers: { GET: async () => textResponse(robotsTxt(), 'text/plain') } },
});
