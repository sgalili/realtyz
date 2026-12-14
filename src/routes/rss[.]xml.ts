import { createFileRoute } from '@tanstack/react-router';
import { rssXml, textResponse } from '@/lib/site/machineContent';

export const Route = createFileRoute('/rss.xml')({
  server: { handlers: { GET: async () => textResponse(rssXml(), 'application/rss+xml') } },
});
