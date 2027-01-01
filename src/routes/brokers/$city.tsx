import { createFileRoute, notFound } from '@tanstack/react-router';
import { cityBySlug, cityDescription, cityFaqs, cityLabel, cityPath, cityTitle } from '@/lib/site/cityPages';
import { getCityMarket } from '@/lib/cityMarket.functions';
import { CityPageView } from '@/components/public/CityPageView';
import { SITE, absoluteUrl } from '@/lib/site/publicSiteContent';

const ld = (data: unknown) => ({ type: 'application/ld+json', children: JSON.stringify(data).replace(/</g, '\\u003c') });

export const Route = createFileRoute('/brokers/$city')({
  // Full server rendering: search engines read the whole page without running scripts.
  ssr: true,
  loader: async ({ params }) => {
    const city = cityBySlug(params.city);
    if (!city) throw notFound();
    const market = await getCityMarket({ data: { slug: city.slug } }).catch(() => null);
    return { market };
  },
  head: ({ params }) => {
    const city = cityBySlug(params.city);
    if (!city) return { meta: [{ title: 'TORAFF' }, { name: 'robots', content: 'noindex' }] };
    const url = absoluteUrl(cityPath(city));
    return {
      meta: [
        { title: cityTitle(city) },
        { name: 'description', content: cityDescription(city) },
        { name: 'robots', content: 'index, follow, max-image-preview:large' },
        { property: 'og:type', content: 'website' },
        { property: 'og:url', content: url },
        { property: 'og:title', content: cityTitle(city) },
        { property: 'og:description', content: cityDescription(city) },
        { property: 'og:image', content: SITE.ogImage },
        { name: 'twitter:card', content: 'summary_large_image' },
      ],
      links: [{ rel: 'canonical', href: url }],
      scripts: [
        ld({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
          { '@type': 'ListItem', position: 1, name: SITE.name, item: `${SITE.origin}/` },
          { '@type': 'ListItem', position: 2, name: 'מתווכים לפי עיר', item: absoluteUrl('/brokers') },
          { '@type': 'ListItem', position: 3, name: cityLabel(city), item: url },
        ] }),
        ld({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: cityFaqs(city).map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }),
      ],
    };
  },
  component: CityRoute,
});

function CityRoute() {
  const { city: slug } = Route.useParams();
  const { market } = Route.useLoaderData();
  const city = cityBySlug(slug)!;
  return <CityPageView city={city} market={market} />;
}
