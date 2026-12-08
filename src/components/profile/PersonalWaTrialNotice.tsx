import { CheckCircle2 } from 'lucide-react';

/**
 * Bottom-of-flow transparency for the personal WhatsApp connection:
 * what the free trial costs afterwards, and why connecting is worth it for a broker.
 */
export function PersonalWaTrialNotice() {
  const benefits = [
    'עבודה ישירה מהמספר האישי שלך, מוכר ונגיש ללקוחות',
    'מענה מהיר וטבעי ללידים ולמתעניינים',
    'ניהול שיח והפצת עדכונים רציפים מתוך המערכת',
    'חיסכון בזמן ותיאום מהיר יותר מול לקוחות',
  ];
  return (
    <section className="space-y-3 rounded-xl border border-social-whatsapp/25 bg-social-whatsapp/5 p-4 text-start" aria-label="יתרונות הוואטסאפ האישי ותנאי הניסיון">
      <p className="rounded-lg bg-background p-2.5 text-center text-sm font-semibold">בתום 3 ימי הניסיון חינם התעריף הוא 59 ש"ח לחודש</p>
      <ul className="space-y-1.5">
        {benefits.map(benefit => <li key={benefit} className="flex items-start gap-2 text-sm"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-social-whatsapp" aria-hidden="true" />{benefit}</li>)}
      </ul>
    </section>
  );
}
