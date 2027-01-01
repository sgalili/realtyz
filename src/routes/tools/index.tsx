import { createFileRoute } from '@tanstack/react-router';
import { ToolsIndexView } from '@/components/public/CalculatorsView';
import { SITE, absoluteUrl } from '@/lib/site/publicSiteContent';

const TITLE = 'מחשבונים חינמיים למתווכי נדל״ן: עמלת תיווך, מס רכישה, משכנתא | טוראף';
const DESCRIPTION = 'מחשבון עמלת תיווך, מחשבון מס רכישה ומחשבון משכנתא, בחינם ובלי הרשמה. של טוראף TORAFF, מערכת העבודה למתווכי נדל״ן.';

export const Route = createFileRoute('/tools/')({
  ssr: true,
  head: () => ({
    meta: [
      { title: TITLE }, { name: 'description', content: DESCRIPTION }, { name: 'robots', content: 'index, follow' },
      { property: 'og:title', content: TITLE }, { property: 'og:description', content: DESCRIPTION }, { property: 'og:url', content: absoluteUrl('/tools') }, { property: 'og:image', content: SITE.ogImage },
    ],
    links: [{ rel: 'canonical', href: absoluteUrl('/tools') }],
  }),
  component: ToolsIndexView,
});
