/** The WhatsApp welcome every new self registered user gets from Rita on TORAFF's official number. {{1}} is the first name. */
/** v2 is v1 without the green circle emoji. v1 stays in use until Meta approves v2. */
export const WELCOME_TEMPLATE_NAME = 'toraff_welcome_signup_v2';
export const LEGACY_WELCOME_TEMPLATE_NAME = 'toraff_welcome_signup_v1';
export const WELCOME_TEMPLATE_LANGUAGE = 'he';
export const WELCOME_BODY = `היי {{1}}, כאן ריטה מצוות TORAFF 👋
שמחה שהצטרפת! הנה מה שאפשר לעשות איתי:

חיבור ישיר לוואטסאפ שלך: אני עונה ללקוחות בצ׳אט ובקבוצות, בשמך או בשמי

👀 ניטור קבוצות וואטסאפ: כל מי שמחפש או מציע נכס מגיע אליך עם תשובה מוכנה

🚀 פרסום אוטומטי לקבוצות פייסבוק בלחיצה

🎯 סינון לידים כדי להתמקד בפניות הרלוונטיות

🏠 התאמות חכמות בין נכסים ללידים

✍️ יצירת חתימה דיגיטלית בקלות

⏱️ פחות עבודה שחורה ויותר זמן לעסקאות

הכי מהיר להתחיל: לכתוב לי כאן "תעלי את הנכסים שלי".
בכל שאלה אני כאן,
ריטה | TORAFF`;
export const welcomeText = (firstName: string) => WELCOME_BODY.replace('{{1}}', firstName);
/** The personal line sends the same text as free text. */
export const PERSONAL_WELCOME_BODY = WELCOME_BODY;
export const personalWelcomeText = (firstName: string) => PERSONAL_WELCOME_BODY.replace('{{1}}', firstName);
export const firstNameOf = (full: string | null | undefined) => (full ?? '').trim().split(/\s+/)[0] || 'שלום';
export function intlPhone(raw: string | null | undefined): string | null {
  let d = String(raw ?? '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = `972${d.slice(1)}`;
  return /^9725\d{8}$/.test(d) ? d : null;
}
