import { PUBLIC_FAQS, PUBLIC_PAGES, SITE, absoluteUrl, publicPage } from './publicSiteContent';

type HeadScript = { type: string; children: string };

function ld(data: unknown): HeadScript {
  // "<" is escaped so page text can never close the script tag.
  return { type: 'application/ld+json', children: JSON.stringify(data).replace(/</g, '\\u003c') };
}

export function organizationLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${SITE.origin}/#organization`,
    name: SITE.name,
    alternateName: [...SITE.alternateNames],
    url: `${SITE.origin}/`,
    logo: SITE.logo,
    description: SITE.description,
    ...(SITE.socialProfiles.length ? { sameAs: [...SITE.socialProfiles] } : {}),
  };
}

export function websiteLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${SITE.origin}/#website`,
    name: SITE.name,
    alternateName: [...SITE.alternateNames],
    url: `${SITE.origin}/`,
    inLanguage: SITE.language,
    publisher: { '@id': `${SITE.origin}/#organization` },
  };
}

export function softwareLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: SITE.name,
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
    url: `${SITE.origin}/`,
    inLanguage: SITE.language,
    description: SITE.description,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'ILS', description: 'הרשמה חינם, חיוב לפי שימוש בקרדיטים' },
    publisher: { '@id': `${SITE.origin}/#organization` },
  };
}

export function breadcrumbLd(path: string, label: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: SITE.name, item: `${SITE.origin}/` },
      { '@type': 'ListItem', position: 2, name: label, item: absoluteUrl(path) },
    ],
  };
}

export function faqLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: PUBLIC_FAQS.map(item => ({ '@type': 'Question', name: item.q, acceptedAnswer: { '@type': 'Answer', text: item.a } })),
  };
}

/** Site-wide tags and structured data, served from the root route. */
export function siteRootHeadExtras() {
  return {
    meta: [
      { property: 'og:site_name', content: `${SITE.name} טוראף` },
      { property: 'og:locale', content: SITE.locale },
      { property: 'og:image:alt', content: `${SITE.name}, ${SITE.tagline}` },
    ],
    links: [
      { rel: 'alternate', type: 'application/rss+xml', title: `${SITE.name} RSS`, href: '/rss.xml' },
      { rel: 'alternate', type: 'text/markdown', title: `${SITE.name} Markdown`, href: '/api/public/content.md' },
      { rel: 'author', href: '/humans.txt' },
    ],
    scripts: [ld(organizationLd()), ld(websiteLd())],
  };
}

/**
 * Complete server-rendered head for a public page: unique title and description, canonical,
 * Open Graph and Twitter tags, and the page's structured data.
 * `canonicalPath` points duplicate URLs (such as /about-toraff) at the main one.
 */
export function publicPageHead(path: string, canonicalPath = path) {
  const page = publicPage(canonicalPath) ?? publicPage(path) ?? PUBLIC_PAGES[0]!;
  const url = absoluteUrl(canonicalPath);
  const scripts: HeadScript[] = [];
  if (page.label) scripts.push(ld(breadcrumbLd(page.path, page.label)));
  if (page.path === '/') scripts.push(ld(softwareLd()));
  if (page.path === '/faq') scripts.push(ld(faqLd()));
  return {
    meta: [
      { title: page.title },
      { name: 'description', content: page.description },
      { name: 'robots', content: 'index, follow, max-image-preview:large' },
      { property: 'og:type', content: 'website' },
      { property: 'og:url', content: url },
      { property: 'og:title', content: page.title },
      { property: 'og:description', content: page.description },
      { property: 'og:image', content: SITE.ogImage },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: page.title },
      { name: 'twitter:description', content: page.description },
      { name: 'twitter:image', content: SITE.ogImage },
    ],
    links: [{ rel: 'canonical', href: url }],
    scripts,
  };
}
