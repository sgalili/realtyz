import { createFileRoute, notFound } from '@tanstack/react-router';
import { guideBySlug, guidePath } from '@/lib/site/guides';
import { GuidePageView } from '@/components/public/GuidesView';
import { SITE, absoluteUrl } from '@/lib/site/publicSiteContent';
import { KNOWLEDGE_CATEGORIES } from '@/lib/site/knowledgeCategories';

const ld = (data: unknown) => ({ type: 'application/ld+json', children: JSON.stringify(data).replace(/</g, '\\u003c') });

export const Route = createFileRoute('/guides/$slug')({
  ssr: true,
  loader: ({ params }) => { if (!guideBySlug(params.slug)) throw notFound(); return null; },
  head: ({ params }) => {
    const guide = guideBySlug(params.slug);
    if (!guide) return { meta: [{ title: 'TORAFF' }, { name: 'robots', content: 'noindex' }] };
    const url = absoluteUrl(guidePath(guide));
    return {
      meta: [
        { title: guide.metaTitle },
        { name: 'description', content: guide.description },
        { name: 'robots', content: 'index, follow, max-image-preview:large' },
        { property: 'og:type', content: 'article' },
        { property: 'og:url', content: url },
        { property: 'og:title', content: guide.title },
        { property: 'og:description', content: guide.description },
        { property: 'og:image', content: SITE.ogImage },
        { property: 'article:modified_time', content: guide.updated },
      ],
      links: [{ rel: 'canonical', href: url }],
      scripts: [
        ld({ '@context': 'https://schema.org', '@type': 'Article', headline: guide.title, description: guide.description, inLanguage: 'he', datePublished: guide.updated, dateModified: guide.updated, mainEntityOfPage: url, image: SITE.ogImage, author: { '@type': 'Organization', name: SITE.name, url: `${SITE.origin}/` }, publisher: { '@id': `${SITE.origin}/#organization` }, articleSection: KNOWLEDGE_CATEGORIES.find(c => c.key === guide.category)?.title, isPartOf: { '@id': `${SITE.origin}/#website` } }),
        ld({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
          { '@type': 'ListItem', position: 1, name: SITE.name, item: `${SITE.origin}/` },
          { '@type': 'ListItem', position: 2, name: 'מדריכים למתווכים', item: absoluteUrl('/guides') },
          { '@type': 'ListItem', position: 3, name: guide.title, item: url },
        ] }),
        ld({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: guide.faqs.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }),
      ],
    };
  },
  component: GuideRoute,
});

function GuideRoute() {
  const { slug } = Route.useParams();
  return <GuidePageView guide={guideBySlug(slug)!} />;
}
