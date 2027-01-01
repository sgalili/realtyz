import { createFileRoute, notFound } from '@tanstack/react-router';
import { toolBySlug, toolPath } from '@/lib/site/calculators';
import { ToolPageView } from '@/components/public/CalculatorsView';
import { SITE, absoluteUrl } from '@/lib/site/publicSiteContent';

const ld = (data: unknown) => ({ type: 'application/ld+json', children: JSON.stringify(data).replace(/</g, '\\u003c') });

export const Route = createFileRoute('/tools/$tool')({
  ssr: true,
  loader: ({ params }) => { if (!toolBySlug(params.tool)) throw notFound(); return null; },
  head: ({ params }) => {
    const tool = toolBySlug(params.tool);
    if (!tool) return { meta: [{ title: 'TORAFF' }, { name: 'robots', content: 'noindex' }] };
    const url = absoluteUrl(toolPath(tool));
    return {
      meta: [
        { title: tool.title },
        { name: 'description', content: tool.description },
        { name: 'robots', content: 'index, follow' },
        { property: 'og:type', content: 'website' },
        { property: 'og:url', content: url },
        { property: 'og:title', content: tool.title },
        { property: 'og:description', content: tool.description },
        { property: 'og:image', content: SITE.ogImage },
      ],
      links: [{ rel: 'canonical', href: url }],
      scripts: [
        ld({ '@context': 'https://schema.org', '@type': 'WebApplication', name: tool.name, url, applicationCategory: 'FinanceApplication', operatingSystem: 'All', inLanguage: 'he', isAccessibleForFree: true, offers: { '@type': 'Offer', price: 0, priceCurrency: 'ILS' }, publisher: { '@type': 'Organization', name: SITE.name, url: `${SITE.origin}/` } }),
        ld({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
          { '@type': 'ListItem', position: 1, name: SITE.name, item: `${SITE.origin}/` },
          { '@type': 'ListItem', position: 2, name: 'מחשבונים למתווכים', item: absoluteUrl('/tools') },
          { '@type': 'ListItem', position: 3, name: tool.name, item: url },
        ] }),
        ld({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: tool.faqs.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }),
      ],
    };
  },
  component: ToolRoute,
});

function ToolRoute() {
  const { tool } = Route.useParams();
  return <ToolPageView tool={toolBySlug(tool)!} />;
}
