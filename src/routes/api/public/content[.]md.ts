import { createFileRoute } from '@tanstack/react-router';
import { contentMarkdown, textResponse } from '@/lib/site/machineContent';

export const Route = createFileRoute('/api/public/content.md')({
  server: { handlers: { GET: async () => textResponse(contentMarkdown(), 'text/markdown') } },
});
