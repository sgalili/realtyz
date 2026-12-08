import { useEffect, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, CheckCircle2, Laptop } from 'lucide-react';

const ring = 'rounded-lg ring-4 ring-destructive ring-offset-2 ring-offset-background';

function Phone({ children }: { children: ReactNode }) {
  return <div dir="rtl" className="mx-auto flex h-56 w-40 flex-col gap-2 overflow-hidden rounded-[1.5rem] border-4 border-foreground/80 bg-background p-3 text-[11px]">{children}</div>;
}
const Row = ({ text, mark }: { text: string; mark?: boolean }) => <div className={`px-2 py-1.5 ${mark ? ring : 'text-muted-foreground'}`}>{text}</div>;
const Hidden = () => <div className="h-3 w-full rounded bg-muted blur-[1px]" aria-label="מידע אישי מוסתר" />;

const slides: { title: string; screen: ReactNode }[] = [
  { title: 'פותחים את התפריט (שלוש הנקודות למעלה) ובוחרים "מכשירים מקושרים"', screen: <Phone><div className="flex justify-between font-bold"><span>WhatsApp</span><span>⋮</span></div><div className="space-y-1 rounded-md border p-1"><Row text="קבוצה חדשה" /><Row text="מכשירים מקושרים" mark /><Row text="הגדרות" /></div><Hidden /><Hidden /><Hidden /></Phone> },
  { title: 'לוחצים על הכפתור הירוק "קישור מכשיר"', screen: <Phone><p className="font-bold">מכשירים מקושרים</p><Laptop className="mx-auto h-10 w-10 text-muted-foreground" /><div className={`rounded-full bg-social-whatsapp py-1.5 text-center font-bold text-social-foreground ${ring}`}>קישור מכשיר</div><Hidden /></Phone> },
  { title: 'בוחרים למטה "קישור באמצעות מספר טלפון"', screen: <Phone><div className="mx-auto h-24 w-24 rounded bg-muted" aria-hidden="true" /><p className="text-center text-muted-foreground">סריקת קוד</p><div className={`mt-auto py-1 text-center font-semibold text-social-whatsapp ${ring}`}>קישור באמצעות מספר טלפון</div></Phone> },
  { title: 'מקלידים ידנית את 8 התווים שמופיעים כאן (אי אפשר להדביק) וממתינים לאישור', screen: <Phone><p className="text-center font-bold">הזינו קוד</p><div dir="ltr" className={`grid grid-cols-8 gap-0.5 p-1 ${ring}`}>{'ABCD1234'.split('').map((c, i) => <span key={i} className="rounded border text-center font-bold">{c}</span>)}</div><p className="text-center text-muted-foreground">מתחבר…</p></Phone> },
  { title: 'הקישור הושלם. חוזרים לכאן, והמסך עובר לשלב הסיום', screen: <Phone><CheckCircle2 className="mx-auto mt-6 h-14 w-14 text-social-whatsapp" /><p className="text-center font-bold">המכשיר קושר</p><p className="text-center text-muted-foreground">חוזרים לטוראף</p></Phone> },
];

/** Linking guide: advances every 4 seconds, holds while pressed, and offers pause and manual paging. */
export function WhatsAppLinkSlider() {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [held, setHeld] = useState(false);
  useEffect(() => { setPlaying(!window.matchMedia('(prefers-reduced-motion: reduce)').matches); }, []);
  useEffect(() => {
    if (!playing || held) return;
    const id = window.setTimeout(() => setIndex(i => (i + 1) % slides.length), 4000);
    return () => window.clearTimeout(id);
  }, [playing, held, index]);
  const go = (d: number) => { setPlaying(false); setIndex(i => (i + d + slides.length) % slides.length); };
  const slide = slides[index] ?? slides[0]!;
  const release = () => setHeld(false);
  return (
    <section aria-roledescription="carousel" aria-label="איך מקשרים בטלפון" className="space-y-3 rounded-xl border bg-muted/40 p-4 text-center">
      <p className="text-lg font-semibold">איך מקשרים בטלפון</p>
      <div className="select-none touch-pan-y" onPointerDown={() => setHeld(true)} onPointerUp={release} onPointerLeave={release} onPointerCancel={release} onContextMenu={e => e.preventDefault()}>
        <div aria-live={playing ? 'off' : 'polite'} className="space-y-3">
          {slide.screen}
          <p className="min-h-14 text-lg leading-snug"><b>שלב {index + 1}:</b> {slide.title}</p>
        </div>
      </div>
      <div className="flex items-center justify-center gap-3">
        <button type="button" aria-label="השלב הקודם" className="rounded-full border p-2" onClick={() => go(-1)}><ChevronRight className="h-5 w-5" /></button>
        <div className="flex gap-1.5">{slides.map((_, i) => <button key={i} type="button" aria-label={`שלב ${i + 1}`} aria-current={i === index ? 'step' : undefined} onClick={() => { setPlaying(false); setIndex(i); }} className={`h-2.5 rounded-full transition-all ${i === index ? 'w-6 bg-social-whatsapp' : 'w-2.5 bg-border'}`} />)}</div>
        <button type="button" aria-label="השלב הבא" className="rounded-full border p-2" onClick={() => go(1)}><ChevronLeft className="h-5 w-5" /></button>
        <button type="button" aria-label={playing ? 'עצירת ההסבר' : 'הפעלת ההסבר'} className="rounded-full border p-2" onClick={() => setPlaying(p => !p)}>{playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}</button>
      </div>
    </section>
  );
}
