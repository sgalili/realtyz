import { GUIDES, guidePath } from '@/lib/site/guides';
import { TOOL_PAGES, toolPath } from '@/lib/site/calculators';
import { CITY_PAGES, cityLabel, cityPath } from './cityPages';
import { ABOUT_SECTIONS, MACHINE_ENDPOINTS, PRODUCT_FEATURES, PUBLIC_FAQS, PUBLIC_PAGES, SITE, absoluteUrl } from './publicSiteContent';

/** Crawlers and AI agents may read every public page; private, one-time and API paths stay out. */
export const AI_CRAWLERS = [
  'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-User', 'Claude-SearchBot', 'anthropic-ai',
  'PerplexityBot', 'Perplexity-User', 'Google-Extended', 'Applebot', 'Applebot-Extended', 'Bingbot', 'Googlebot',
  'CCBot', 'Meta-ExternalAgent', 'FacebookBot', 'facebookexternalhit', 'Twitterbot', 'LinkedInBot', 'DuckAssistBot', 'cohere-ai', 'MistralAI-User', 'YouBot', 'Amazonbot',
];

const PRIVATE_PATHS = ['/api/', '/share/', '/sign/', '/i/', '/r/', '/go/', '/ref/', '/oauth/', '/invite', '/reset-password', '/unsubscribe', '/tour-confirm', '/demo/', '/super-admin'];

export function robotsTxt() {
  const rules = ['Allow: /', 'Allow: /api/public/content.md', 'Allow: /api/public/content.json', ...PRIVATE_PATHS.map(path => `Disallow: ${path}`)].join('\n');
  const groups = `${[...AI_CRAWLERS, '*'].map(agent => `User-agent: ${agent}`).join('\n')}\n${rules}`;
  return `# ${SITE.name}: ${SITE.origin}\n# Public pages are open to search engines and AI agents. See /llms.txt\n\n${groups}\n\nSitemap: ${SITE.origin}/sitemap.xml\n`;
}

const xml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function sitemapXml() {
  const urls = PUBLIC_PAGES.map(page => `  <url>\n    <loc>${xml(absoluteUrl(page.path))}</loc>\n    <lastmod>${page.updated}</lastmod>\n    <changefreq>${page.changefreq}</changefreq>\n    <priority>${page.priority.toFixed(1)}</priority>\n  </url>`).join('\n');
  const cityUrls = ['/brokers', ...CITY_PAGES.map(cityPath), '/tools', ...TOOL_PAGES.map(toolPath), '/guides', ...GUIDES.map(guidePath)].map(path => `  <url>\n    <loc>${xml(absoluteUrl(path))}</loc>\n    <changefreq>weekly</changefreq>\n    <priority>0.7</priority>\n  </url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n${cityUrls}\n</urlset>\n`;
}

export function rssXml() {
  const latest = PUBLIC_PAGES.reduce((max, page) => page.updated > max ? page.updated : max, '');
  const items = [...PUBLIC_PAGES].sort((a, b) => b.updated.localeCompare(a.updated) || b.priority - a.priority).map(page => `    <item>\n      <title>${xml(page.title)}</title>\n      <link>${xml(absoluteUrl(page.path))}</link>\n      <guid isPermaLink="true">${xml(absoluteUrl(page.path))}</guid>\n      <description>${xml(page.description)}</description>\n      <pubDate>${new Date(`${page.updated}T08:00:00Z`).toUTCString()}</pubDate>\n    </item>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n  <channel>\n    <title>${xml(SITE.name)}</title>\n    <link>${SITE.origin}/</link>\n    <description>${xml(SITE.description)}</description>\n    <language>${SITE.language}</language>\n    <lastBuildDate>${new Date(`${latest}T08:00:00Z`).toUTCString()}</lastBuildDate>\n    <atom:link href="${SITE.origin}/rss.xml" rel="self" type="application/rss+xml"/>\n${items}\n  </channel>\n</rss>\n`;
}

export function humansTxt() {
  return `/* TEAM */\nProduct: ${SITE.name}\nSite: ${SITE.origin}\nLocation: Israel\n\n/* SITE */\nLanguage: Hebrew\nStandards: HTML5, CSS3, WCAG 2.1 AA (target)\nComponents: React, TanStack Start, Tailwind CSS, Supabase\nLast update: ${PUBLIC_PAGES.reduce((max, page) => page.updated > max ? page.updated : max, '')}\n`;
}

export function llmsTxt() {
  const pages = PUBLIC_PAGES.map(page => `- [${page.label ?? 'דף הבית'}](${absoluteUrl(page.path)}): ${page.description}`).join('\n');
  const guides = GUIDES.map(g => `- [${g.title}](${absoluteUrl(guidePath(g))}): ${g.description}`).join('\n');
  const tools = TOOL_PAGES.map(t => `- [${t.name}](${absoluteUrl(toolPath(t))}): ${t.description}`).join('\n');
  const cities = CITY_PAGES.map(c => `[${cityLabel(c)}](${absoluteUrl(cityPath(c))})`).join(', ');
  const machine = MACHINE_ENDPOINTS.map(item => `- [${item.path}](${SITE.origin}${item.path}): ${item.text}`).join('\n');
  const features = PRODUCT_FEATURES.map(feature => `- ${feature.name}: ${feature.text}`).join('\n');
  return `# ${SITE.name}\n\n> ${SITE.description}\n\n${SITE.name} (${SITE.alternateName}) היא מערכת עבודה בעברית למתווכי נדל״ן ולמשרדי תיווך בישראל. ריטה, סוכנת ה-AI של המערכת, מסייעת בתוכן, בפניות ובמעקב, והמתווך מאשר כל פעולה חיצונית.\n\n## עמודים\n${pages}\n\n## מתווכים לפי עיר\n\n${cities}\n\n## מחשבונים חינמיים\n${tools}\n\n## מדריכים למתווכים\n${guides}\n\n## מוצרים ויכולות\n${features}\n\n## תוכן למכונות\n${machine}\n\n## Optional\n- [כניסה והרשמה](${SITE.origin}/auth): הרשמה חינם עם קוד אימות לנייד\n`;
}

/** The complete public content as Markdown: used by llms-full.txt and /api/public/content.md. */
export function contentMarkdown() {
  const about = ABOUT_SECTIONS.map(section => `### ${section.title}\n\n${section.text}`).join('\n\n');
  const features = PRODUCT_FEATURES.map(feature => `- **${feature.name}:** ${feature.text}`).join('\n');
  const faq = PUBLIC_FAQS.map(item => `### ${item.q}\n\n${item.a}`).join('\n\n');
  const pages = PUBLIC_PAGES.map(page => `- [${page.label ?? 'דף הבית'}](${absoluteUrl(page.path)}): ${page.description}`).join('\n');
  return `# ${SITE.name}: ${SITE.tagline}\n\n${SITE.description}\n\nכתובת: ${SITE.origin}/\n\n## מה זה ${SITE.name}\n\n${about}\n\n## יכולות\n\n${features}\n\n## שאלות ותשובות\n\n${faq}\n\n## עמודים ציבוריים\n\n${pages}\n`;
}

export function contentJson() {
  return {
    name: SITE.name,
    alternateName: [...SITE.alternateNames],
    url: `${SITE.origin}/`,
    language: SITE.language,
    tagline: SITE.tagline,
    description: SITE.description,
    about: ABOUT_SECTIONS,
    features: PRODUCT_FEATURES,
    faq: PUBLIC_FAQS.map(item => ({ question: item.q, answer: item.a })),
    pages: PUBLIC_PAGES.map(page => ({ url: absoluteUrl(page.path), title: page.title, description: page.description, updated: page.updated })),
    endpoints: MACHINE_ENDPOINTS.map(item => ({ url: `${SITE.origin}${item.path}`, description: item.text })),
    socialProfiles: SITE.socialProfiles,
  };
}

/** Plain text responses for crawlers: cached at the edge for an hour, readable from any origin. */
export function textResponse(body: string, type: string) {
  return new Response(body, { headers: {
    'Content-Type': `${type}; charset=utf-8`,
    'Cache-Control': 'public, max-age=3600, s-maxage=3600',
    'Access-Control-Allow-Origin': '*',
    'X-Content-Type-Options': 'nosniff',
  } });
}
