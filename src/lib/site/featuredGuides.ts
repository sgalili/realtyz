/**
 * A short, hand picked list of the strongest guides, linked from the home page, the city pages,
 * the calculators and the footer, so search engines reach them from every public page.
 * Kept tiny on purpose: it must not pull the whole guides library into those pages.
 */
export type FeaturedGuide = { slug: string; title: string };
export const FEATURED_GUIDES: FeaturedGuide[] = [
  { slug: 'respond-to-real-estate-leads-fast', title: 'איך לענות מהר לפניות ולא לאבד לקוחות' },
  { slug: 'commission-objection-handling', title: 'מה עונים ללקוח שאומר שהעמלה גבוהה' },
  { slug: 'get-exclusivity-from-sellers', title: 'איך להשיג בלעדיות ממוכר' },
  { slug: 'yad2-listing-tips', title: 'פרסום דירה ביד 2 שמביא יותר פניות' },
  { slug: 'whatsapp-for-real-estate-brokers', title: 'וואטסאפ למתווך: אישי, עסקי או רשמי' },
  { slug: 'brokerage-order-form', title: 'הזמנת שירותי תיווך שמבטיחה את העמלה' },
  { slug: 'purchase-tax-explained', title: 'מס רכישה: מה להסביר לקונה' },
  { slug: 'ai-for-real-estate-brokers', title: 'בינה מלאכותית למתווכים' },
];
/** The guides that go deeper on each calculator's subject. */
export const TOOL_GUIDES: Record<string, FeaturedGuide[]> = {
  commission: [
    { slug: 'commission-objection-handling', title: 'מה עונים ללקוח שאומר שהעמלה גבוהה' },
    { slug: 'vat-on-brokerage-fee', title: 'מע״מ על עמלת תיווך וחשבונית' },
    { slug: 'prevent-commission-disputes', title: '7 הרגלים שמונעים מחלוקת על עמלה' },
  ],
  'purchase-tax': [
    { slug: 'purchase-tax-explained', title: 'מס רכישה: מה להסביר לקונה' },
    { slug: 'closing-costs-home-purchase', title: 'הוצאות נלוות בקניית דירה' },
    { slug: 'capital-gains-tax-basics', title: 'מס שבח ופטור לדירה יחידה' },
  ],
  mortgage: [
    { slug: 'mortgage-financing-ratio', title: 'משכנתא ואחוזי מימון' },
    { slug: 'mortgage-pre-approval', title: 'אישור עקרוני למשכנתא' },
    { slug: 'mortgage-for-home-upgraders', title: 'משכנתא למשפרי דיור' },
  ],
};
export const featuredPath = (g: FeaturedGuide) => `/guides/${g.slug}`;
