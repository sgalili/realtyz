import { createFileRoute } from '@tanstack/react-router';
import { CityIndexView } from '@/components/public/CityPageView';
import { SITE, absoluteUrl } from '@/lib/site/publicSiteContent';

const TITLE = 'מערכת למתווכי נדל״ן לפי עיר | TORAFF';
const DESCRIPTION = 'TORAFF למתווכים בכל הארץ: תל אביב, ירושלים, חיפה, הרצליה, נתניה ועוד. ריטה עונה ללקוחות, ייבוא מיד2 ו-CRM. הרשמה חינם.';

export const Route = createFileRoute('/brokers/')({
  ssr: true,
  head: () => ({
    meta: [
      { title: TITLE }, { name: 'description', content: DESCRIPTION }, { name: 'robots', content: 'index, follow' },
      { property: 'og:title', content: TITLE }, { property: 'og:description', content: DESCRIPTION }, { property: 'og:url', content: absoluteUrl('/brokers') }, { property: 'og:image', content: SITE.ogImage },
    ],
    links: [{ rel: 'canonical', href: absoluteUrl('/brokers') }],
  }),
  component: CityIndexView,
});
