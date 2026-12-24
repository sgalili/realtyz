import { createFileRoute } from "@tanstack/react-router";
import JoinLanding from "@/pages/JoinLanding";

export const Route = createFileRoute("/join")({
  head: () => ({ meta: [{ title: 'ריטה, העוזרת שכל מתווך חלם עליה. בחינם. | TORAFF' }, { name: 'description', content: 'ריטה עונה לפניות בוואטסאפ, מפרסמת את הנכסים שלך בקבוצות ומוצאת לך קונים ומוכרים. בלי מנוי ובלי כרטיס אשראי.' }, { property: 'og:title', content: 'ריטה, העוזרת שכל מתווך חלם עליה. בחינם.' }, { property: 'og:description', content: 'בלי מנוי ובלי כרטיס אשראי. ההרשמה דקה.' }, { property: 'og:image', content: 'https://toraff.co.il/wa/invite-c.jpg' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' }] }),
  component: () => <JoinLanding />,
});
