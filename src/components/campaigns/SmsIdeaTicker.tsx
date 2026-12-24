import { useEffect, useState } from 'react';
import { Lightbulb } from 'lucide-react';

/** Ideas for what a broker can text clients, by audience and property match. Tapping one puts it in the message. */
export const SMS_CAMPAIGN_IDEAS = [
  { who: 'לקונים שמחפשים בעיר', text: 'היי [שם_פרטי], נכנס עכשיו נכס חדש ב[עיר] שמתאים בדיוק למה שחיפשת. רוצה לשמוע פרטים לפני שהוא מתפרסם?' },
  { who: 'למוכרים באזור', text: 'היי [שם_פרטי], בחודש האחרון נמכרו בשכונה שלך 3 דירות במחירים גבוהים מהצפוי. רוצה הערכת שווי חינם לנכס שלך?' },
  { who: 'לשוכרים לפני סוף חוזה', text: 'היי [שם_פרטי], החוזה שלך מתקרב לסיום? יש לי כמה דירות להשכרה שמתאימות לך, פנויות מהחודש הבא.' },
  { who: 'לקונים אחרי סיור', text: 'היי [שם_פרטי], תודה שהגעת לראות את הנכס. המוכר פתוח להצעות השבוע, זה הזמן לדבר.' },
  { who: 'למשכירים', text: 'היי [שם_פרטי], יש לי שוכרים בדוקים עם ערבויות שמחפשים בדיוק נכס כמו שלך. נשמח למצוא לך שוכר תוך שבוע.' },
  { who: 'ירידת מחיר בנכס', text: 'היי [שם_פרטי], הנכס ששאלת עליו ירד במחיר. אם הוא עדיין מעניין אותך, כדאי לקבוע סיור השבוע.' },
  { who: 'בית פתוח', text: 'היי [שם_פרטי], בשבת הקרובה בית פתוח בנכס חדש ב[עיר] בין 10:00 ל12:00. מוזמן להגיע או לקבוע שעה אחרת.' },
  { who: 'ללקוחות רדומים', text: 'היי [שם_פרטי], עבר זמן מאז שדיברנו. השוק זז, ויש כמה הזדמנויות חדשות שאשמח להראות לך.' },
  { who: 'נכס בלעדי', text: 'היי [שם_פרטי], קיבלתי בלעדיות על נכס שעוד לא פורסם באף אתר. אתה ברשימת הראשונים שמקבלים אותו.' },
  { who: 'אחרי עסקה', text: 'היי [שם_פרטי], מזל טוב על הבית החדש! אם יש לך חברים שמחפשים, אשמח לעזור גם להם.' },
] as const;

export function SmsIdeaTicker({ onPick }: { onPick: (text: string) => void }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return;
    const t = window.setInterval(() => setIndex(i => (i + 1) % SMS_CAMPAIGN_IDEAS.length), 5000);
    return () => window.clearInterval(t);
  }, [paused]);
  const idea = SMS_CAMPAIGN_IDEAS[index];
  return <button type="button" dir="rtl" onClick={() => onPick(idea.text)} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
    aria-label={`רעיון למסרון ${idea.who}: ${idea.text}. לחיצה מכניסה אותו להודעה`}
    className="flex w-full items-start gap-2 rounded-md !border-0 bg-muted/40 px-3 py-2 text-right !shadow-none">
    <Lightbulb className="mt-0.5 h-4 w-4 shrink-0" style={{ color: '#f59e0b' }} aria-hidden />
    <span key={index} className="min-w-0 animate-in fade-in duration-500 text-sm leading-snug">
      <b>{idea.who}: </b><span className="text-muted-foreground">{idea.text}</span>
    </span>
  </button>;
}
