import type { PersonalGender } from '../../supabase/functions/_shared/personalLanguage';

/** Drafts are not approvals. The approved literal is never rewritten. */
export const WHATSAPP_INITIAL_TEMPLATES = [
  { key: 'new_lead_immediate_response', title: 'מענה ראשוני לפנייה', body: 'שלום, תודה על הפנייה. קיבלתי את הפרטים ואשמח לעזור בחיפוש הנכס המתאים. אפשר להשיב כאן עם האזור, התקציב והדברים החשובים לך כדי שנוכל להתקדם.' },
  { key: 'lead_reply_followup', title: 'המשך מענה לפנייה', body: 'שלום, בהמשך לפנייה שלך רציתי לבדוק אם יש שאלות נוספות או פרטים שחשוב להשלים. אשמח לעזור ולשלוח מידע על נכסים מתאימים. אפשר להשיב כאן בזמן שנוח לך.' },
  { key: 'new_exclusive_listing_alert', title: 'נכס חדש שמתאים לחיפוש', body: 'שלום, רציתי לעדכן על נכס חדש שעשוי להתאים לחיפוש שלך. אשמח לשלוח פרטים ותמונות ולתאם ביקור בזמן נוח. אם העדפות החיפוש השתנו, אפשר לעדכן אותי כאן.' },
  { key: 'property_open_house', title: 'הזמנה ליום פתוח', body: 'שלום, אנחנו מקיימים יום פתוח בנכס ונשמח להזמין אותך לביקור. אפשר להשיב כאן לקבלת הכתובת והשעות ולתיאום הגעה. אם המועד לא מתאים, נמצא יחד זמן אחר.' },
  { key: 'property_price_update', title: 'עדכון מחיר נכס', body: 'שלום, המחיר של נכס שבדקת עודכן. אשמח לשתף בפרטים המעודכנים ולבדוק אם הוא מתאים לצרכים ולתקציב שלך. אפשר להשיב כאן כדי לקבל מידע נוסף או לתאם ביקור.' },
  { key: 'reengagement', title: 'חידוש קשר', body: 'שלום, רציתי לבדוק אם חיפוש הנכס שלך עדיין רלוונטי. אשמח לשמוע מה חשוב לך כיום ולהציע נכסים מתאימים. אם כבר נמצא נכס, אפשר לעדכן אותי כדי שאפסיק לשלוח הצעות.' },
  { key: 'postviewing_feedback_request', title: 'משוב לאחר ביקור', body: 'שלום, תודה על הביקור בנכס. אשמח לשמוע איך התרשמת ואם יש שאלות נוספות לגבי הנכס או העסקה. אפשר להשיב כאן ואחזור עם הפרטים, או נתאם המשך שיחה בזמן נוח.' },
] as const;

export function initialTemplateBody(key: string, sender: PersonalGender, recipient: PersonalGender): string {
  const item = WHATSAPP_INITIAL_TEMPLATES.find(row => row.key === key);
  if (!item) return '';
  const senderEnding = sender === 'female' ? 'אני זמינה כאן לשאלות.' : 'אני זמין כאן לשאלות.';
  const recipientEnding = recipient === 'female' ? 'אם תרצי, נוכל להמשיך כאן.' : 'אם תרצה, נוכל להמשיך כאן.';
  return `${item.body}\n${senderEnding} ${recipientEnding}`;
}
/** Built-in starters the picker may show: only those Meta has actually approved (any gender variant). */
export function approvedInitialTemplates<T extends { name: string }>(approved: readonly T[]) {
  return WHATSAPP_INITIAL_TEMPLATES.flatMap(item => {
    const match = approved.find(row => row.name === item.key || row.name === `${item.key}_male` || row.name === `${item.key}_female`);
    return match ? [{ item, approved: match }] : [];
  });
}
