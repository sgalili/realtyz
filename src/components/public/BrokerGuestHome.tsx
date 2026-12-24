import { useEffect, useRef, useState, type CSSProperties, type TransitionEvent } from 'react';
import { Building2, ClipboardList, FileSignature, Megaphone, MessageCircle, Sparkles, UserPlus, Users, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Link } from '@/lib/router-compat';
import ritaProperties from '@/assets/rita-hero/rita-properties.webp.asset.json';
import ritaGroups from '@/assets/rita-hero/rita-groups.webp.asset.json';
import ritaDay from '@/assets/rita-hero/rita-day.webp.asset.json';
import ritaInquiries from '@/assets/rita-hero/rita-inquiries.webp.asset.json';
import ritaShapeIntro from '@/assets/rita-hero/rita-shape-intro.png.asset.json';
import ritaShapeProperties from '@/assets/rita-hero/rita-shape-properties.png.asset.json';
import ritaShapeGroups from '@/assets/rita-hero/rita-shape-groups.png.asset.json';
import ritaShapeInquiries from '@/assets/rita-hero/rita-shape-inquiries.png.asset.json';
import ritaShapeClient from '@/assets/rita-hero/rita-shape-client.png.asset.json';
import ritaShapeSignature from '@/assets/rita-hero/rita-shape-signature.png.asset.json';
import ritaIntro from '@/assets/rita-hero/rita-intro.webp.asset.json';
import ritaClient from '@/assets/rita-hero/rita-client.webp.asset.json';
import ritaSignature from '@/assets/rita-hero/rita-signature.webp.asset.json';
import { BrandLogo } from '@/components/social/BrandLogo';
import { PLATFORMS } from '@/components/landing/LogoTickers';
import { VisitorRitaChat } from './VisitorRitaChat';
import { GuestHomeMore } from './GuestHomeMore';

type Pose = 'standing' | 'reclining';
/** The WhatsApp logo in its own green, wherever a slide or a card shows its icon. */
const WhatsappMark = (({ className = '' }: { className?: string }) => <BrandLogo platform="whatsapp" size={28} className={className} />) as unknown as LucideIcon;
type Slide = { icon?: LucideIcon; title: string; accent: string; text: string; rita?: 'pointing'; art?: { src: string; shape?: string; pose: Pose; alt: string; side?: 'right' } };

/** Slide 0 is the main pitch; each following slide matches one feature card below, in the same order and color. */
const intro: Slide = { title: 'פחות ניירת.', accent: 'יותר עסקאות.', text: '20 קרדיטים מתנה בהרשמה. בלי מנוי ובלי התחייבות.', rita: 'pointing', icon: Sparkles, art: { src: ritaIntro.url, shape: ritaShapeIntro.url, pose: 'standing', alt: 'ריטה, סוכנת ה-AI של TORAFF' } };
const benefits: (Slide & { icon: LucideIcon; card: string; cardText: string })[] = [
  { icon: WhatsappMark, card: 'הוואטסאפ האישי, עם ריטה בפנים', cardText: 'מחברים בסריקת קוד, וריטה עונה, מסננת ומתאמת בשמך.', title: 'הוואטסאפ שלך.', accent: 'עם ריטה בפנים.', text: 'מחברים את הוואטסאפ האישי שלך בסריקת קוד. ריטה עונה מיד, מסננת ומעבירה אליך רק לקוחות רציניים. שליחה מדורגת שומרת על המספר מחסימות, ולצידו גם הוואטסאפ הרשמי של ריטה.', art: { src: ritaInquiries.url, shape: ritaShapeInquiries.url, pose: 'standing', alt: 'ריטה מחזיקה קוביית טלפון והודעה' } },
  { icon: Building2, card: 'כל הנכסים שלך, מסודרים', cardText: 'ייבוא בקליק אחד וניהול נוח של כל תיק הנכסים.', title: 'כל הנכסים.', accent: 'בקליק אחד.', text: 'מייבאים את כל הנכסים בקליק אחד ומנהלים אותם בקלות וביעילות בממשק של טוראף.', art: { src: ritaProperties.url, shape: ritaShapeProperties.url, pose: 'standing', alt: 'ריטה מציגה קוביית זכוכית עם בית' } },
  { icon: Megaphone, card: 'קבוצות פייסבוק על אוטומט', cardText: 'ריטה כותבת, מפרסמת, מגיבה ומחממת לקוחות.', title: 'הקבוצות', accent: 'עובדות בשבילך.', text: 'ריטה כותבת ומעצבת פוסטים, מפרסמת ומפיצה בקבוצות, עונה לתגובות ומחממת לקוחות עד שהם מוכנים לשיחה.', art: { src: ritaGroups.url, shape: ritaShapeGroups.url, pose: 'standing', alt: 'ריטה מחזיקה קוביות של פייסבוק, אינסטגרם ווואטסאפ', side: 'right' } },
  { icon: ClipboardList, card: 'יום עבודה בשליטה', cardText: 'משימות, סיורים ותזכורות שמסודרים בשבילך.', title: 'היום שלך,', accent: 'בשליטה מלאה.', text: 'משימות, סיורים ותזכורות מסודרים מראש, כדי שתתפנה למה שחשוב באמת: לסגור עסקאות.', art: { src: ritaDay.url, pose: 'reclining', alt: 'ריטה שוכבת ומחזיקה קוביית לוח שנה' } },
  { icon: Users, card: 'כרטיס לקוח אחד לכל הערוצים', cardText: 'וואטסאפ, מייל, פייסבוק ושיחות במסך אחד.', title: 'לקוח אחד,', accent: 'כרטיס אחד.', text: 'לכל לקוח יש כרטיס אחד שמרכז את כל השיחות מכל הערוצים, כך שהכול מול העיניים במסך אחד.', art: { src: ritaClient.url, shape: ritaShapeClient.url, pose: 'standing', alt: 'ריטה מחזיקה קוביית כרטיס לקוח' } },
  { icon: FileSignature, card: 'חתימה דיגיטלית בלי ניירת', cardText: 'שליחת מסמכים לחתימה ומעקב אחר כל שלב.', title: 'חתימה דיגיטלית', accent: 'בתוך דקות.', text: 'שולחים מסמך, הלקוח חותם מהנייד ואתם רואים כל שלב. בלי מנוי, משלמים רק כשמשתמשים.', art: { src: ritaSignature.url, shape: ritaShapeSignature.url, pose: 'standing', alt: 'ריטה מציגה קוביית חתימה דיגיטלית' } },
];
const slides: Slide[] = [intro, ...benefits];
/** The live guest home slides, shown read-only in the super admin tutorials area (brokers only mode). */
export const BROKER_GUEST_SLIDES = slides.map(s => ({ title: s.title, accent: s.accent, text: s.text, image: s.art?.src ?? null }));
/** One background color per slide, in slide order. */
export const SLIDE_COLORS = ['#0B4F4A', '#075E54', '#102A43', '#4A2574', '#8C2D19', '#6E470B', '#14532D'];
/** Slide 1 stays 4 seconds; every following slide stays 6 seconds. */
export const slideDuration = (slide: number) => (slide === 0 ? 4000 : 6000);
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
    const t = window.setTimeout(next, slideDuration(index % count));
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
    <h1 className="sr-only">TORAFF: מערכת ההפעלה למתווכי נדל״ן, עם ריטה סוכנת ה-AI</h1>
    <div ref={banner} className="broker-guest-intro relative isolate overflow-hidden rounded-[24px] sm:rounded-[28px]" style={{ background: SLIDE_COLORS[active] }}>
      <div aria-hidden="true" className="broker-guest-ambient pointer-events-none absolute inset-0 overflow-hidden"><span /><span /><span /><span /><span />
        <svg className="broker-guest-wave" viewBox="0 0 1440 200" preserveAspectRatio="none"><path d="M0 120 C 240 60 480 180 720 120 S 1200 60 1440 120 V200 H0Z" /></svg>
        <svg className="broker-guest-wave broker-guest-wave-2" viewBox="0 0 1440 200" preserveAspectRatio="none"><path d="M0 140 C 300 90 540 190 840 130 S 1260 100 1440 140 V200 H0Z" /></svg>
        <i className="broker-guest-mist" /></div>
      <div className="broker-guest-slides relative z-10 overflow-hidden" aria-roledescription="קרוסלה" aria-label="מה TORAFF עושה בשבילך"
        onPointerDown={e => { setHeld(true); startX.current = e.clientX; }}
        onPointerUp={e => release(e.clientX)} onPointerCancel={() => release(null)} onPointerLeave={() => { if (held) release(null); }}
        onContextMenu={e => { if (held) e.preventDefault(); }}>
        <div className="flex" style={{ transform: `translateX(${index * 100}%)`, transition: animate ? 'transform 700ms cubic-bezier(.22,.8,.25,1)' : 'none' }} onTransitionEnd={onTrackEnd}>
        {[...slides, slides[0]].map((s, i) => { const clone = i === count; const n = i % count; const reclining = s.art?.pose === 'reclining'; const right = s.art?.side === 'right'; const Icon = s.icon;
          const standing = s.art && !reclining;
          return <div key={i} role="group" aria-roledescription="שקופית" aria-hidden={clone || n !== active} aria-label={`${n + 1} מתוך ${count}`} className="relative flex h-[460px] w-full shrink-0 flex-col overflow-hidden px-5 pt-7 sm:h-[510px] sm:px-10 sm:pt-10">
          {Icon && <Icon aria-hidden="true" strokeWidth={1.5} className={`broker-guest-slide-icon pointer-events-none absolute bottom-16 hidden h-12 w-12 sm:block ${right ? 'left-[10%]' : 'left-[44%]'} ${Icon === FileSignature ? '!text-orange-500' : ''}`} />}
          <div className="relative z-10 min-h-0 flex-1">
            {/* Standing Rita floats with her own silhouette as the wrap shape, so each text line follows her contour. */}
            {standing && <img src={s.art!.src} alt={s.art!.alt} draggable={false} crossOrigin="anonymous"
              style={{ shapeOutside: `url(${s.art!.shape ?? s.art!.src})`, shapeMargin: '14px', shapeImageThreshold: 0.5 }}
              className={`broker-guest-rita-float pointer-events-none h-[418px] w-auto max-w-[44%] sm:-mt-4 sm:h-[474px] ${right ? 'float-right -ms-1 me-4' : 'float-left -me-1 ms-4'}`} />}
            <div className={reclining ? 'max-w-full sm:max-w-[46%]' : ''}>
              <p className="mt-1 text-[30px] font-extrabold leading-tight sm:text-5xl">{s.title}<br /><span className={`text-guest-sun ${right ? "inline-block whitespace-nowrap ps-2 text-[clamp(22px,6.4vw,30px)] sm:text-5xl" : ""}`}>{s.accent}</span></p>
              <p className="mt-3 text-[19px] leading-relaxed sm:text-[24px]">{s.text}</p>
            </div>
            {n === count - 1 && <div className="mt-5">
              <Button asChild style={{ backgroundColor: '#29a845', color: '#ffffff', opacity: 1 }} className="h-12 gap-2 px-5 text-lg font-bold hover:brightness-95"><Link to="/auth?mode=signup" tabIndex={clone ? -1 : undefined}><UserPlus className="h-5 w-5" />הרשמה חינם</Link></Button>
            </div>}
            {s.rita === 'pointing' && <div className="pt-5">
              <Button variant="link" className="h-auto p-0 text-lg font-bold text-guest-on-stage" tabIndex={clone ? -1 : undefined} onClick={() => setChat(true)}><MessageCircle className="me-2 h-5 w-5" />דברו עם ריטה</Button>
            </div>}
          </div>
          {reclining && <img src={s.art!.src} alt={s.art!.alt} width={1200} height={561} draggable={false} className="pointer-events-none absolute bottom-7 left-[2%] z-0 w-[96%] object-contain sm:bottom-8 sm:left-[3%] sm:w-[60%]" />}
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
        <Icon className={`mt-1 h-7 w-7 shrink-0 ${Icon === FileSignature ? '!text-orange-500' : ''}`} aria-hidden="true" />
        <div><h2 className="text-xl font-bold text-foreground">{card}</h2><p className="mt-1 text-base leading-relaxed text-muted-foreground">{cardText}</p></div>
      </button>)}
    </div>
    <GuestHomeMore onRita={() => setChat(true)} />
    {chat && <VisitorRitaChat dialogOnly onClose={() => setChat(false)} />}
  </section>;
}
