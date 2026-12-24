import { usePersonalWaTrialDays } from '@/hooks/usePersonalWaTrialDays';
import { CheckCircle2 } from 'lucide-react';

/**
 * Bottom-of-flow transparency for the personal WhatsApp connection:
 * the short benefit list first, and the rate that follows the free trial underneath it.
 */
export function PersonalWaTrialNotice() {
  const trialDays = usePersonalWaTrialDays().data ?? 7;
  const benefits = [
    'עבודה ישירה מהמספר האישי והמוכר שלך מול לקוחות',
    'יצירה, כתיבה ופרסום מודעות בקבוצות בהתאמה אישית של AI לאופי כל קבוצה',
    'ניטור הודעות בקבוצות לפי מילות מפתח עם מענה אוטומטי או הצפה חכמה אליך',
    'פרסום אוטומטי בסטטוסים וניהול שוטף של קמפיינים',
    'עבודה באוטומט מלא או בחצי אוטומט עם אפשרות לערוך ולאשר כל הודעה לפני שליחה',
    'מענה מהיר וטבעי ללידים ומתעניינים וחיסכון אדיר בזמן',
  ];
  return (
    <section className="shrink-0 space-y-3 overflow-visible break-words rounded-xl border border-social-whatsapp/25 bg-social-whatsapp/5 p-4 text-start" aria-label="יתרונות הוואטסאפ שלי ותנאי הניסיון">
      <h3 className="text-lg font-bold">מה אפשר לעשות עם הוואטסאפ האישי שלך?</h3>
      <ul className="space-y-2">
        {benefits.map(benefit => <li key={benefit} className="flex items-start gap-2 text-base"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-social-whatsapp" aria-hidden="true" />{benefit}</li>)}
      </ul>
      <p className="mb-1 whitespace-normal rounded-lg border border-social-whatsapp/20 bg-background p-2.5 text-center text-base font-semibold leading-snug">בתום {trialDays} ימי הניסיון התעריף הוא 59 ש"ח לחודש</p>
    </section>
  );
}
