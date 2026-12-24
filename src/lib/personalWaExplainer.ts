// The personal WhatsApp explainer: shown in the existing explainer cards (TutorialHost / ExplainerCard)
// from the inline promo's "מה זה נותן?". Only real features; the last step's green button opens the connect wizard.
import type { Tutorial } from '@/lib/tutorials';
import { nudgeOffer, PERSONAL_WA_CONNECT_URL, type PersonalWaNudgeStage } from '@/lib/personalWaNudgePolicy';

export const PERSONAL_WA_EXPLAINER_ID = 'promo:personal-wa';

export function personalWaExplainer(stage: PersonalWaNudgeStage, trialDays: number): Tutorial {
  const offer = nudgeOffer(stage, trialDays);
  return { id: PERSONAL_WA_EXPLAINER_ID, title: 'הוואטסאפ שלי', slides: [
    { icon: 'whatsapp', medallion: 'intro', title: 'הוואטסאפ שלך, עם ריטה בפנים', body: 'מחברים את הוואטסאפ האישי שלך בדקה, בלי להחליף מספר ובלי טלפון נוסף. מאותו רגע ריטה עובדת בשבילך מהמספר שלך.' },
    { icon: 'monitoring', medallion: 'groups', title: 'לקוחות מהקבוצות, לפני כולם', body: 'ריטה מקשיבה לקבוצות הוואטסאפ שלך 24 שעות ביממה ומתריעה ברגע שמישהו מחפש או מציע בדיוק מה שמעניין אותך. **[semi]טיוטה לאישורך**, או ריטה שפונה בפרטי ומנהלת את השיחה.' },
    { icon: 'campaigns', title: 'קמפיין מהמספר שלך', body: 'הודעה, נכס או הקלטה של ריטה לאנשי קשר, לקבוצות ולסטטוס. שליחה בקצב בטוח ששומר על המספר, ופרסום חוזר לקבוצות.' },
    { icon: 'auto', title: 'ענו לך? ריטה כבר עונה', body: 'לכל תשובה מחכה טיוטה (**[semi]חצי אוטומטי**), או שריטה עונה לבד (**[auto]אוטומטי**), בשמך או בשמה. רואים הכול בזמן אמת: נשלחו, נקראו וענו.' },
    { icon: 'tasks', medallion: 'day', title: 'ריטה מנהלת את המשרד', body: 'מתוך השיחות ריטה מוסיפה סיורים, תזכורות ומטלות, וסריקה גורפת מוצאת לקוחות שהבטחת לחזור אליהם.' },
    { icon: 'whatsapp', celebrate: true, title: stage === 'unpaid' ? 'ממשיכים מאיפה שעצרת' : `${trialDays} ימים עלינו`, body: offer.note, action: { label: offer.cta, to: PERSONAL_WA_CONNECT_URL } },
  ] };
}
