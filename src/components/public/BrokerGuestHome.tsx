import { useEffect, useRef, useState, type CSSProperties, type TransitionEvent } from 'react';
import { Building2, ClipboardList, FileSignature, Megaphone, MessageCircle, UserPlus, Users, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Link } from '@/lib/router-compat';
import ritaPointing from '@/assets/rita-pointing.webp';
import ritaProperties from '@/assets/rita-hero/rita-properties.webp.asset.json';
import ritaGroups from '@/assets/rita-hero/rita-groups.webp.asset.json';
import ritaDay from '@/assets/rita-hero/rita-day.webp.asset.json';
import ritaInquiries from '@/assets/rita-hero/rita-inquiries.webp.asset.json';
import ritaClient from '@/assets/rita-hero/rita-client.webp.asset.json';
import ritaSignature from '@/assets/rita-hero/rita-signature.webp.asset.json';
import { BrandLogo } from '@/components/social/BrandLogo';
import { PLATFORMS } from '@/components/landing/LogoTickers';
import { VisitorRitaChat } from './VisitorRitaChat';

type Pose = 'standing' | 'reclining';
type Slide = { icon?: LucideIcon; title: string; accent: string; text: string; rita?: 'pointing'; art?: { src: string; pose: Pose; alt: string } };

/** Slide 0 is the main pitch; each following slide matches one feature card below, in the same order and color. */
const intro: Slide = { title: 'פחות ניירת.', accent: 'יותר עסקאות.', text: 'ללא מנוי חודשי וללא התחייבות', rita: 'pointing' };
const benefits: (Slide & { icon: LucideIcon; card: string; cardText: string })[] = [
  { icon: Building2, card: 'כל הנכסים שלך, מסודרים', cardText: 'ייבוא בקליק אחד וניהול נוח של כל תיק הנכסים.', title: 'כל הנכסים.', accent: 'בקליק אחד.', text: 'מייבאים את כל הנכסים בקליק אחד ומנהלים אותם בקלות וביעילות בממשק של טוראף.', art: { src: ritaProperties.url, pose: 'standing', alt: 'ריטה מציגה קוביית זכוכית עם בית' } },
  { icon: Megaphone, card: 'קבוצות פייסבוק על אוטומט', cardText: 'ריטה כותבת, מפרסמת, מגיבה ומחממת לידים.', title: 'הקבוצות', accent: 'עובדות בשבילך.', text: 'ריטה כותבת ומעצבת פוסטים, מפרסמת ומפיצה בקבוצות, עונה לתגובות ומחממת לידים עד שהם מוכנים לשיחה.', art: { src: ritaGroups.url, pose: 'standing', alt: 'ריטה מחזיקה קוביות של פייסבוק, אינסטגרם ווואטסאפ' } },
  { icon: ClipboardList, card: 'יום עבודה בשליטה', cardText: 'משימות, סיורים ותזכורות שמסודרים בשבילך.', title: 'היום שלך,', accent: 'בשליטה מלאה.', text: 'משימות, סיורים ותזכורות מסודרים מראש, כדי שתתפנה למה שחשוב באמת: לסגור עסקאות.', art: { src: ritaDay.url, pose: 'reclining', alt: 'ריטה שוכבת ומחזיקה קוביית לוח שנה' } },
  { icon: MessageCircle, card: 'ריטה מטפלת בפניות', cardText: 'מענה מיידי, בירור צרכים ומעקב אחר כל ליד.', title: 'אף פנייה', accent: 'לא נופלת.', text: 'ריטה עונה מיד, מבררת מה הלקוח מחפש ומעבירה אליך רק לידים רציניים.', art: { src: ritaInquiries.url, pose: 'standing', alt: 'ריטה מחזיקה קוביית טלפון והודעה' } },
  { icon: Users, card: 'כרטיס לקוח אחד לכל הערוצים', cardText: 'וואטסאפ, מייל, פייסבוק ושיחות במסך אחד.', title: 'לקוח אחד,', accent: 'כרטיס אחד.', text: 'לכל לקוח יש כרטיס אחד שמרכז את כל השיחות מכל הערוצים, כך שהכול מול העיניים במסך אחד.', art: { src: ritaClient.url, pose: 'standing', alt: 'ריטה מחזיקה קוביית כרטיס לקוח' } },
  { icon: FileSignature, card: 'חתימה דיגיטלית בלי ניירת', cardText: 'שליחת מסמכים לחתימה ומעקב אחר כל שלב.', title: 'חתימה דיגיטלית', accent: 'בתוך דקות.', text: 'שולחים מסמך, הלקוח חותם מהנייד ואתם רואים כל שלב. בלי מנוי, משלמים רק כשמשתמשים.', art: { src: ritaSignature.url, pose: 'standing', alt: 'ריטה מציגה קוביית חתימה דיגיטלית' } },
];
const slides: Slide[] = [intro, ...benefits];
/** One background color per slide, in slide order. */
export const SLIDE_COLORS = ['#0B4F4A', '#102A43', '#4A2574', '#0D47A1', '#8C2D19', '#6E470B', '#14532D'];
export const AUTOPLAY_MS = 4000;
// Each half repeats the logos enough to stay wider than the screen, so the loop never shows a gap.
const marquee = [...PLATFORMS, ...PLATFORMS, ...PLATFORMS];
const count = slides.length;

export function BrokerGuestHome() {
  // index runs 0..count; index === count is a copy of slide 0 so 7 → 1 keeps moving forward.
  const [index, setIndex] = useState(0);
  const [animate, setAnimate] = useState(true);
  const [held, setHeld] = useState(false);
  const [chat, setChat] = useState(false);
  const banner = useRef<HTMLDivElement>(null);
  const startX = useRef<number | null>(null);
  const active = index % count;
  const goTo = (i: number) => { setAnimate(true); setIndex(i); };
  const next = () => { setAnimate(true); setIndex(i => (i >= count ? 1 : i + 1)); };
  const prev = () => {
    if (index === 0) { setAnimate(false); setIndex(count); requestAnimationFrame(() => requestAnimationFrame(() => { setAnimate(true); setIndex(count - 1); })); }
    else goTo(index - 1);
  };
  useEffect(() => {
    if (held) return;
    const t = window.setTimeout(next, AUTOPLAY_MS);
    return () => window.clearTimeout(t);
  }, [index, held]);
  const onTrackEnd = (e: TransitionEvent) => {
    if (e.target !== e.currentTarget || index !== count) return;
    setAnimate(false); setIndex(0);
  };
  useEffect(() => { if (!animate) { const r = requestAnimationFrame(() => setAnimate(true)); return () => cancelAnimationFrame(r); } }, [animate]);
  const release = (x: number | null) => {
    setHeld(false);
    if (startX.current != null && x != null) { const dx = x - startX.current; if (dx > 50) next(); else if (dx < -50) prev(); }
    startX.current = null;
  };

  return <section dir="rtl" data-no-hero-wave className="broker-guest-welcome mx-auto w-full max-w-5xl pb-5">
    <div ref={banner} className="broker-guest-intro relative isolate overflow-hidden" style={{ background: SLIDE_COLORS[active] }}>
      <div aria-hidden="true" className="broker-guest-ambient pointer-events-none absolute inset-0 overflow-hidden"><span /><span /><span /><span /><span /></div>
      <div className="broker-guest-slides relative z-10 overflow-hidden" aria-roledescription="קרוסלה" aria-label="מה TORAFF עושה בשבילך"
        onPointerDown={e => { setHeld(true); startX.current = e.clientX; }}
        onPointerUp={e => release(e.clientX)} onPointerCancel={() => release(null)} onPointerLeave={() => { if (held) release(null); }}
        onContextMenu={e => { if (held) e.preventDefault(); }}>
        <div className="flex" style={{ transform: `translateX(${index * 100}%)`, transition: animate ? 'transform 700ms cubic-bezier(.22,.8,.25,1)' : 'none' }} onTransitionEnd={onTrackEnd}>
        {[...slides, slides[0]].map((s, i) => { const clone = i === count; const n = i % count; const reclining = s.art?.pose === 'reclining';
          return <div key={i} role="group" aria-roledescription="שקופית" aria-hidden={clone || n !== active} aria-label={`${n + 1} מתוך ${count}`} className="relative flex min-h-[400px] w-full shrink-0 flex-col px-5 pb-12 pt-7 sm:min-h-[440px] sm:px-10 sm:pt-10">
          <div className={`relative z-10 ${s.rita === 'pointing' ? 'max-w-[60%] sm:max-w-[58%]' : reclining ? 'max-w-full sm:max-w-[48%]' : s.art ? 'max-w-[60%] sm:max-w-[56%]' : ''}`}>
            <p className="mt-1 text-[30px] font-extrabold leading-tight sm:text-5xl">{s.title}<br /><span className="text-guest-sun">{s.accent}</span></p>
            <p className="mt-3 max-w-lg text-base leading-relaxed sm:text-lg">{s.text}</p>
          </div>
          {(n === 0 || n === count - 1) && <div className="relative z-10 mt-5 flex">
            <Button asChild className="h-12 gap-2 bg-guest-sun px-5 text-lg font-bold text-guest-ink hover:bg-guest-sun/90"><Link to="/auth?mode=signup" tabIndex={clone ? -1 : undefined}><UserPlus className="h-5 w-5" />הרשמה חינם</Link></Button>
          </div>}
          {s.rita === 'pointing' && <div className="relative z-10 mt-auto pb-2 pt-4">
            <Button variant="link" className="h-auto p-0 text-lg font-bold text-guest-on-stage" tabIndex={clone ? -1 : undefined} onClick={() => setChat(true)}><MessageCircle className="me-2 h-5 w-5" />דברו עם ריטה</Button>
          </div>}
          {s.rita === 'pointing' && <img src={ritaPointing} alt="ריטה, סוכנת ה-AI של TORAFF" width={768} height={1376} draggable={false} className="broker-guest-rita pointer-events-none absolute bottom-0 left-2 -scale-x-100 h-[280px] w-32 object-contain object-bottom sm:left-6 sm:h-[390px] sm:w-56" />}
          {s.art && (reclining
            ? <img src={s.art.src} alt={s.art.alt} width={1200} height={561} draggable={false} className="pointer-events-none relative z-0 mt-auto w-[82%] self-end object-contain sm:absolute sm:bottom-12 sm:left-6 sm:w-[46%]" />
            : <img src={s.art.src} alt={s.art.alt} draggable={false} className="pointer-events-none absolute bottom-3 left-3 z-0 h-[330px] w-auto max-w-[38%] object-contain object-bottom sm:left-10 sm:h-[410px]" />)}
        </div>; })}
        </div>
      </div>
      <div className="absolute inset-x-0 bottom-4 z-20 flex justify-center gap-2" role="tablist" aria-label="בחירת שקופית">
        {slides.map((_, i) => <button key={i} type="button" role="tab" aria-selected={active === i} aria-label={`שקופית ${i + 1}`} onClick={() => goTo(i)} className={`h-2 rounded-full transition-all ${active === i ? 'w-6 bg-guest-sun' : 'w-2 bg-guest-on-stage/40'}`} />)}
      </div>
    </div>
    <div dir="ltr" className="broker-guest-strip overflow-hidden border-b border-border bg-background py-3" aria-label="תקשורת וניהול במקום אחד">
      <div className="broker-guest-track flex w-max" dir="ltr">{[0, 1].map(dup => <div key={dup} aria-hidden={dup === 1} className="flex shrink-0 items-center gap-8 pe-8">{marquee.map((platform, i) => <BrandLogo key={`${platform}-${i}`} platform={platform} size={26} />)}</div>)}</div>
    </div>
    <div className="grid sm:grid-cols-2">
      {benefits.map(({ icon: Icon, card, cardText }, index) => <button type="button" key={card} style={{ '--benefit-color': SLIDE_COLORS[index + 1] } as CSSProperties} data-tone={index} data-active={active === index + 1} aria-pressed={active === index + 1} onClick={() => { goTo(index + 1); banner.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }} className="broker-guest-benefit flex gap-4 px-5 py-5 text-right sm:px-7">
        <Icon className="mt-1 h-7 w-7 shrink-0" aria-hidden="true" />
        <div><h2 className="text-xl font-bold text-foreground">{card}</h2><p className="mt-1 text-base leading-relaxed text-muted-foreground">{cardText}</p></div>
      </button>)}
    </div>
    {chat && <VisitorRitaChat dialogOnly onClose={() => setChat(false)} />}
  </section>;
}
