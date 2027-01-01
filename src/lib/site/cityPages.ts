/** City landing pages for brokers: one page per city, found by Google for "מערכת למתווכים ב..." searches.
 *  name is exactly the city as listings store it, so the page can count that city's market. */
export type CityPage = { slug: string; name: string; short?: string; region: string };

export const CITY_PAGES: CityPage[] = [
  { slug: 'tel-aviv', name: 'תל אביב יפו', short: 'תל אביב', region: 'מרכז' },
  { slug: 'jerusalem', name: 'ירושלים', region: 'ירושלים' },
  { slug: 'haifa', name: 'חיפה', region: 'צפון' },
  { slug: 'herzliya', name: 'הרצליה', region: 'שרון' },
  { slug: 'netanya', name: 'נתניה', region: 'שרון' },
  { slug: 'rishon-lezion', name: 'ראשון לציון', region: 'מרכז' },
  { slug: 'ramat-gan', name: 'רמת גן', region: 'מרכז' },
  { slug: 'beer-sheva', name: 'באר שבע', region: 'דרום' },
  { slug: 'petah-tikva', name: 'פתח תקווה', region: 'מרכז' },
  { slug: 'ashkelon', name: 'אשקלון', region: 'דרום' },
  { slug: 'ramat-hasharon', name: 'רמת השרון', region: 'שרון' },
  { slug: 'bat-yam', name: 'בת ים', region: 'מרכז' },
  { slug: 'ashdod', name: 'אשדוד', region: 'דרום' },
  { slug: 'holon', name: 'חולון', region: 'מרכז' },
  { slug: 'raanana', name: 'רעננה', region: 'שרון' },
  { slug: 'rehovot', name: 'רחובות', region: 'מרכז' },
  { slug: 'modiin', name: 'מודיעין מכבים רעות', short: 'מודיעין', region: 'מרכז' },
  { slug: 'kfar-saba', name: 'כפר סבא', region: 'שרון' },
  { slug: 'hadera', name: 'חדרה', region: 'שרון' },
  { slug: 'beit-shemesh', name: 'בית שמש', region: 'ירושלים' },
  { slug: 'nahariya', name: 'נהריה', region: 'צפון' },
  { slug: 'rosh-haayin', name: 'ראש העין', region: 'מרכז' },
  { slug: 'afula', name: 'עפולה', region: 'צפון' },
  { slug: 'kiryat-gat', name: 'קרית גת', region: 'דרום' },
  { slug: 'eilat', name: 'אילת', region: 'דרום' },
  { slug: 'hod-hasharon', name: 'הוד השרון', region: 'שרון' },
  { slug: 'givatayim', name: 'גבעתיים', region: 'מרכז' },
  { slug: 'harish', name: 'חריש', region: 'צפון' },
  { slug: 'kiryat-ata', name: 'קרית אתא', region: 'צפון' },
  { slug: 'bnei-brak', name: 'בני ברק', region: 'מרכז' },
  { slug: 'karmiel', name: 'כרמיאל', region: 'צפון' },
  { slug: 'yavne', name: 'יבנה', region: 'מרכז' },
  { slug: 'lod', name: 'לוד', region: 'מרכז' },
  { slug: 'kiryat-ono', name: 'קרית אונו', region: 'מרכז' },
  { slug: 'kiryat-bialik', name: 'קרית ביאליק', region: 'צפון' },
  { slug: 'tiberias', name: 'טבריה', region: 'צפון' },
  { slug: 'kiryat-motzkin', name: 'קרית מוצקין', region: 'צפון' },
  { slug: 'ramla', name: 'רמלה', region: 'מרכז' },
  { slug: 'nes-ziona', name: 'נס ציונה', region: 'מרכז' },
  { slug: 'pardes-hanna', name: 'פרדס חנה כרכור', short: 'פרדס חנה', region: 'שרון' },
];

export const cityBySlug = (slug: string) => CITY_PAGES.find(c => c.slug === slug);
export const cityLabel = (c: CityPage) => c.short ?? c.name;
export const cityPath = (c: CityPage) => `/brokers/${c.slug}`;

export const cityTitle = (c: CityPage) => `מערכת למתווכי נדל״ן ב${cityLabel(c)} | טוראף TORAFF`;
export const cityDescription = (c: CityPage) => `TORAFF למתווכים ב${cityLabel(c)}: ריטה עונה ללקוחות בוואטסאפ, ייבוא נכסים מיד2, CRM, קמפיינים והתאמת קונים. הרשמה חינם, בלי מנוי.`;

export function cityFaqs(c: CityPage) {
  const city = cityLabel(c);
  return [
    { q: `איזו מערכת CRM מתאימה למתווכים ב${city}?`, a: `TORAFF בנויה למתווכי נדל״ן בישראל, בעברית מלאה. היא מרכזת את הנכסים שלך ב${city}, את הלקוחות, הקמפיינים והשיחות במקום אחד, וריטה, העוזרת החכמה, עונה ללקוחות בוואטסאפ גם בלילה.` },
    { q: `אפשר לייבא את הנכסים שלי ב${city} מיד2?`, a: 'כן. הנכסים שלך נכנסים למערכת עם התמונות והפרטים, ומשם אפשר לשלוח אותם ללקוחות בלחיצה, לפרסם בקבוצות ולעקוב אחרי הצפיות.' },
    { q: 'כמה זה עולה?', a: 'ההרשמה חינם, בלי מנוי ובלי כרטיס אשראי. מקבלים 20 קרדיטים בהצטרפות ועוד 5 בכל יום, ומשלמים רק על פעולות שמשתמשים בהן.' },
    { q: `איך ריטה עוזרת למתווך ב${city}?`, a: 'ריטה עונה לפניות מהמודעות שלך, שואלת את הלקוח מה הוא מחפש, מתאימה נכסים ושולחת אותם, ורושמת הכול בכרטיס הלקוח. אתה מאשר, והיא ממשיכה.' },
  ];
}
