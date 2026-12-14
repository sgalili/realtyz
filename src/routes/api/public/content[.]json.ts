import { createFileRoute } from '@tanstack/react-router';
import { contentJson, textResponse } from '@/lib/site/machineContent';

export const Route = createFileRoute('/api/public/content.json')({
  server: { handlers: { GET: async () => textResponse(JSON.stringify(contentJson(), null, 2), 'application/json') } },
});
