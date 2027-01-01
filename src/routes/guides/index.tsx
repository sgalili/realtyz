import { createFileRoute } from '@tanstack/react-router';
import { GuidesIndexView } from '@/components/public/GuidesView';
import { SITE, absoluteUrl } from '@/lib/site/publicSiteContent';

const TITLE = 'מדריכים למתווכי נדל״ן: CRM, וואטסאפ, הזמנת תיווך ובלעדיות | טוראף';
const DESCRIPTION = 'מדריכים מעשיים למתווכי נדל״ן: איך לבחור מערכת CRM, לענות מהר לפניות, לעבוד נכון עם וואטסאפ, להחתים הזמנת תיווך ולהשיג בלעדיות.';

export const Route = createFileRoute('/guides/')({
  ssr: true,
  head: () => ({
    meta: [
      { title: TITLE }, { name: 'description', content: DESCRIPTION }, { name: 'robots', content: 'index, follow' },
      { property: 'og:title', content: TITLE }, { property: 'og:description', content: DESCRIPTION }, { property: 'og:url', content: absoluteUrl('/guides') }, { property: 'og:image', content: SITE.ogImage },
    ],
    links: [{ rel: 'canonical', href: absoluteUrl('/guides') }],
  }),
  component: GuidesIndexView,
});
