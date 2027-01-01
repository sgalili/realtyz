import { CityIndexView, CityPageView } from '@/components/public/CityPageView';
import { cityBySlug } from '@/lib/site/cityPages';
import { ToolPageView, ToolsIndexView } from '@/components/public/CalculatorsView';
import { toolBySlug } from '@/lib/site/calculators';
import { GuidePageView, GuidesIndexView } from '@/components/public/GuidesView';
import { guideBySlug } from '@/lib/site/guides';
import type { CityMarket } from '@/lib/cityMarket.functions';
import { ABOUT_SECTIONS, LANDING_COPY, MACHINE_ENDPOINTS, PRODUCT_FEATURES, PUBLIC_FAQS, PUBLIC_PAGES, SITE, publicPage } from '@/lib/site/publicSiteContent';

/**
 * Plain HTML text of the public pages, sent in the server HTML so that crawlers and AI agents
 * that do not run JavaScript (Grok, GPTBot, ClaudeBot and others) can read the site.
 * The app itself renders in the browser; once JavaScript runs, the html element gets the
 * "js" class (inline script in the root shell) and this block is hidden, so people never
 * see it. The copy is the same public copy the pages show.
 */
export function StaticSiteText({ pathname, cityMarket }: { pathname: string; cityMarket?: CityMarket | null }) {
  // City pages: the same markup the page shows, with the market numbers the server loaded.
  const cityMatch = /^\/brokers\/?([a-z-]*)\/?$/.exec(pathname);
  if (cityMatch) {
    const city = cityMatch[1] ? cityBySlug(cityMatch[1]) : null;
    if (cityMatch[1] && !city) return null;
    return <div id="site-text" dir="rtl" lang="he">{city ? <CityPageView city={city} market={cityMarket ?? null} /> : <CityIndexView />}</div>;
  }
  // Calculators: the same page, with the default example worked out.
  const toolMatch = /^\/tools\/?([a-z-]*)\/?$/.exec(pathname);
  if (toolMatch) {
    const tool = toolMatch[1] ? toolBySlug(toolMatch[1]) : null;
    if (toolMatch[1] && !tool) return null;
    return <div id="site-text" dir="rtl" lang="he">{tool ? <ToolPageView tool={tool} /> : <ToolsIndexView />}</div>;
  }
  const guideMatch = /^\/guides\/?([a-z-]*)\/?$/.exec(pathname);
  if (guideMatch) {
    const guide = guideMatch[1] ? guideBySlug(guideMatch[1]) : null;
    if (guideMatch[1] && !guide) return null;
    return <div id="site-text" dir="rtl" lang="he">{guide ? <GuidePageView guide={guide} /> : <GuidesIndexView />}</div>;
  }
  const path = pathname === '/about-toraff' ? '/what-is-toraff' : pathname;
  const page = publicPage(path);
  if (!page) return null;
  const isFaq = page.path === '/faq';
  const isLanding = page.path === '/landing';
  return (
    <div id="site-text" dir="rtl" lang="he">
      <header>
        <p><a href="/">{SITE.name} ({SITE.alternateName})</a>: {SITE.tagline}</p>
        <nav aria-label="עמודים ציבוריים">
          <ul>
            {PUBLIC_PAGES.map(item => (
              <li key={item.path}><a href={item.path}>{item.label ?? 'דף הבית'}</a></li>
            ))}
            <li><a href="/auth">כניסה והרשמה</a></li>
          </ul>
        </nav>
      </header>
      <main>
        <h1>{page.label ?? `${SITE.alternateName} ${SITE.name}: ${SITE.tagline}`}</h1>
        <p>{page.description}</p>
        {page.path === '/' && <p>{SITE.description}</p>}
        {!isFaq && (
          <section>
            <h2>{isLanding ? 'ניהול לקוחות ונכסים למתווכים' : `מה זה ${SITE.name}`}</h2>
            {(isLanding ? LANDING_COPY.sections : ABOUT_SECTIONS).map(section => (
              <article key={section.title}>
                <h3>{section.title}</h3>
                <p>{section.text}</p>
              </article>
            ))}
          </section>
        )}
        {!isFaq && (
          <section>
            <h2>יכולות</h2>
            <ul>
              {PRODUCT_FEATURES.map(feature => (
                <li key={feature.name}><strong>{feature.name}:</strong> {feature.text}</li>
              ))}
            </ul>
          </section>
        )}
        <section>
          <h2>שאלות ותשובות</h2>
          {(isLanding ? LANDING_COPY.faq : isFaq ? PUBLIC_FAQS : PUBLIC_FAQS.slice(0, 5)).map(item => (
            <article key={item.q}>
              <h3>{item.q}</h3>
              <p>{item.a}</p>
            </article>
          ))}
          {!isFaq && <p><a href="/faq">לכל השאלות והתשובות</a></p>}
        </section>
      </main>
      <footer>
        <ul>
          {MACHINE_ENDPOINTS.map(item => (
            <li key={item.path}><a href={item.path}>{item.text}</a></li>
          ))}
        </ul>
      </footer>
    </div>
  );
}
