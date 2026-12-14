import { createFileRoute } from '@tanstack/react-router';
import { llmsTxt, textResponse } from '@/lib/site/machineContent';

export const Route = createFileRoute('/llms.txt')({
  server: { handlers: { GET: async () => textResponse(llmsTxt(), 'text/plain') } },
});
