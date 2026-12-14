import { createFileRoute } from '@tanstack/react-router';
import { contentMarkdown, textResponse } from '@/lib/site/machineContent';

export const Route = createFileRoute('/llms-full.txt')({
  server: { handlers: { GET: async () => textResponse(contentMarkdown(), 'text/plain') } },
});
