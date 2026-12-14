import { createFileRoute } from '@tanstack/react-router';
import { sitemapXml, textResponse } from '@/lib/site/machineContent';

export const Route = createFileRoute('/sitemap.xml')({
  server: { handlers: { GET: async () => textResponse(sitemapXml(), 'application/xml') } },
});
