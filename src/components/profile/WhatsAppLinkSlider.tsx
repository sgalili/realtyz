import { useEffect, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';

import shot1 from '@/assets/wa-link-1.jpg.asset.json';
import shot2 from '@/assets/wa-link-2.jpg.asset.json';
import shot3 from '@/assets/wa-link-3.jpg.asset.json';
import shot4 from '@/assets/wa-link-4.jpg.asset.json';
import shot5 from '@/assets/wa-link-5.jpg.asset.json';

type Mark = { left: number; top: number; width: number; height: number };
function Shot({ src, mark, alt }: { src: string; mark: Mark; alt: string }) {
  return (
    <div className="relative mx-auto aspect-[480/1120] w-full max-w-[480px] overflow-hidden rounded-lg border-2 border-foreground/80 bg-background">
      <img src={src} alt={alt} width={480} height={1120} draggable={false} className="h-full w-full object-cover" />
      <span aria-hidden="true" className="pointer-events-none absolute rounded-lg border-4 border-destructive" style={{ left: `${mark.left}%`, top: `${mark.top}%`, width: `${mark.width}%`, height: `${mark.height}%` }} />
    </div>
  );
}

const slides: { title: string; screen: ReactNode }[] = [
  { title: 'פותחים את התפריט (שלוש הנקודות למעלה) ובוחרים "מכשירים מקושרים"', screen: <Shot src={shot1.url} alt="תפריט WhatsApp עם מכשירים מקושרים" mark={{ left: 15, top: 20.8, width: 42, height: 6 }} /> },
  { title: 'לוחצים על הכפתור הירוק "קישור מכשיר"', screen: <Shot src={shot2.url} alt="מסך מכשירים מקושרים" mark={{ left: 4, top: 35, width: 92, height: 5.5 }} /> },
  { title: 'בוחרים למטה "קישור באמצעות מספר הטלפון"', screen: <Shot src={shot3.url} alt="מסך סריקת קוד" mark={{ left: 16, top: 89, width: 68, height: 6.5 }} /> },
  { title: 'מקלידים ידנית את 8 התווים שמופיעים כאן (אי אפשר להדביק)', screen: <Shot src={shot4.url} alt="מסך הזנת הקוד" mark={{ left: 3.5, top: 25, width: 93, height: 6.5 }} /> },
  { title: 'ממתינים ל"מתבצעת התחברות", חוזרים לכאן והמסך עובר לשלב הסיום', screen: <Shot src={shot5.url} alt="התחברות מתבצעת" mark={{ left: 7, top: 44, width: 86, height: 11 }} /> },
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
  const slide = slides[index] ?? slides[0];
  if (!slide) return null;
  const release = () => setHeld(false);
  return (
    <section aria-roledescription="carousel" aria-label="איך מקשרים בטלפון" className="min-w-0 space-y-3 rounded-lg border bg-muted/40 p-2 text-center sm:p-4">
      <p className="text-lg font-semibold">איך מקשרים בטלפון</p>
      <div className="select-none touch-pan-y" onPointerDown={() => setHeld(true)} onPointerUp={release} onPointerLeave={release} onPointerCancel={release} onContextMenu={e => e.preventDefault()}>
        <div aria-live={playing ? 'off' : 'polite'} className="space-y-3">
          <p className="flex min-h-24 items-center justify-center text-lg leading-snug sm:min-h-20"><span><b>שלב {index + 1}:</b> {slide.title}</span></p>
          {slide.screen}
        </div>
      </div>
      <div className="flex items-center justify-center gap-3">
        <Button type="button" variant="outline" size="icon" aria-label="השלב הקודם" className="rounded-full" onClick={() => go(-1)}><ChevronRight /></Button>
        <div className="flex gap-1.5">{slides.map((_, i) => <Button key={i} type="button" variant="ghost" aria-label={`שלב ${i + 1}`} aria-current={i === index ? 'step' : undefined} onClick={() => { setPlaying(false); setIndex(i); }} className="h-8 w-5 p-0 hover:bg-transparent"><span className={`h-2.5 w-full rounded-full ${i === index ? 'bg-social-whatsapp' : 'bg-border'}`} /></Button>)}</div>
        <Button type="button" variant="outline" size="icon" aria-label="השלב הבא" className="rounded-full" onClick={() => go(1)}><ChevronLeft /></Button>
        <Button type="button" variant="outline" size="icon" aria-label={playing ? 'עצירת ההסבר' : 'הפעלת ההסבר'} className="rounded-full" onClick={() => setPlaying(p => !p)}>{playing ? <Pause /> : <Play />}</Button>
      </div>
    </section>
  );
}
