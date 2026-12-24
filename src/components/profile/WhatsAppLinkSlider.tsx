import { useState } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

import shot1 from '@/assets/wa-link-1.jpg.asset.json';
import shot2 from '@/assets/wa-link-2.jpg.asset.json';
import shot3 from '@/assets/wa-link-3.jpg.asset.json';
import shot4 from '@/assets/wa-link-4.jpg.asset.json';
import shot5 from '@/assets/wa-link-5.jpg.asset.json';

type Mark = { left: number; top: number; width: number; height: number };
function Shot({ src, mark, alt, compact }: { src: string; mark: Mark; alt: string; compact?: boolean }) {
  const below = mark.top < 15;
  const arrowSize = compact ? 'h-5 w-5' : 'h-10 w-10';
  return (
    <div className={`relative mx-auto aspect-[480/1120] w-full max-w-[480px] overflow-hidden bg-background ${compact ? 'rounded-md border' : 'rounded-lg border-2 border-foreground/80'}`}>
      <img src={src} alt={alt} width={480} height={1120} draggable={false} className="h-full w-full object-cover" />
      <span aria-hidden="true" className={`pointer-events-none absolute border-destructive ${compact ? 'rounded border-2' : 'rounded-lg border-4'}`} style={{ left: `${mark.left}%`, top: `${mark.top}%`, width: `${mark.width}%`, height: `${mark.height}%` }} />
      <span aria-hidden="true" className="pointer-events-none absolute -translate-x-1/2 text-destructive drop-shadow" style={{ left: `${mark.left + mark.width / 2}%`, top: below ? `${mark.top + mark.height}%` : undefined, bottom: below ? undefined : `${100 - mark.top}%` }}>
        {below ? <ArrowUp className={arrowSize} strokeWidth={3} /> : <ArrowDown className={arrowSize} strokeWidth={3} />}
      </span>
    </div>
  );
}

type SlideData = { title: string; src: string; alt: string; mark: Mark };
const slides: SlideData[] = [
  { title: 'פותחים את התפריט (שלוש הנקודות למעלה) ובוחרים "מכשירים מקושרים"', src: shot1.url, alt: 'תפריט WhatsApp עם מכשירים מקושרים', mark: { left: 15, top: 20.8, width: 42, height: 6 } },
  { title: 'לוחצים על הכפתור הירוק "קישור מכשיר"', src: shot2.url, alt: 'מסך מכשירים מקושרים', mark: { left: 4, top: 35, width: 92, height: 5.5 } },
  { title: 'בוחרים למטה "קישור באמצעות מספר הטלפון"', src: shot3.url, alt: 'מסך סריקת קוד', mark: { left: 16, top: 89, width: 68, height: 6.5 } },
  { title: 'מקלידים ידנית את 8 התווים שמופיעים כאן (אי אפשר להדביק)', src: shot4.url, alt: 'מסך הזנת הקוד', mark: { left: 3.5, top: 25, width: 93, height: 6.5 } },
  { title: 'ממתינים ל"מתבצעת התחברות", חוזרים לכאן והמסך עובר לשלב הסיום', src: shot5.url, alt: 'התחברות מתבצעת', mark: { left: 7, top: 44, width: 86, height: 11 } },
];

/** Linking guide: one short explanation, numbered thumbnails, and a manual full screen slider opened only by a click. */
export function WhatsAppLinkSlider() {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <section aria-label="איך מקלידים את קוד הקישור" className="min-w-0 space-y-3 rounded-lg border bg-muted/40 p-3 text-right">
      <ol className="list-inside list-decimal space-y-1 rounded-md bg-background p-3 text-base leading-relaxed">
        <li>פתח את אפליקציית וואטסאפ אצלך במכשיר הטלפון</li>
        <li>פתח את התפריט ובחר מכשירים מקושרים</li>
        <li>לחץ על קישור מכשיר</li>
        <li>בחר למטה קישור באמצעות מספר הטלפון</li>
        <li>הקלד ידנית את הקוד שמופיע כאן</li>
      </ol>
      <div className="grid grid-cols-5 gap-2">
        {slides.map((slide, i) => ({ slide, i })).reverse().map(({ slide, i }) => <button key={i} type="button" aria-label={`פתיחת תמונה ${i + 1} במסך מלא`} onClick={() => setOpen(i)} className="relative min-w-0">
          <Shot src={slide.src} alt={slide.alt} mark={slide.mark} compact />
          <span className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-foreground text-xs font-bold text-background">{i + 1}</span>
        </button>)}
      </div>
      <Dialog open={open !== null} onOpenChange={value => { if (!value) setOpen(null); }}>
        <DialogContent dir="rtl" className="max-h-[100dvh] w-full max-w-lg overflow-y-auto text-right">
          <DialogHeader><DialogTitle>איך מחברים את הוואטסאפ האישי שלך</DialogTitle></DialogHeader>
          {open !== null && <FullSlider index={open} onIndex={setOpen} />}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function FullSlider({ index, onIndex }: { index: number; onIndex: (i: number) => void }) {
  const slide = slides[index] ?? slides[0];
  if (!slide) return null;
  const go = (d: number) => onIndex((index + d + slides.length) % slides.length);
  return (
    <div className="space-y-3 text-center">
      <p className="flex min-h-16 items-center justify-center text-lg leading-snug"><span><b>{index + 1}.</b> {slide.title}</span></p>
      <Shot src={slide.src} alt={slide.alt} mark={slide.mark} />
      <div className="flex items-center justify-center gap-3">
        <Button type="button" variant="outline" size="icon" aria-label="התמונה הקודמת" className="rounded-full" onClick={() => go(-1)}><ChevronRight /></Button>
        <span className="tabular-nums font-semibold">{index + 1} / {slides.length}</span>
        <Button type="button" variant="outline" size="icon" aria-label="התמונה הבאה" className="rounded-full" onClick={() => go(1)}><ChevronLeft /></Button>
      </div>
    </div>
  );
}
