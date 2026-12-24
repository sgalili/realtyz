import { useEffect, useRef, useState, type CSSProperties, type TransitionEvent } from 'react';
import { CircleHelp, Home, ClipboardList, Eye, Megaphone, UserPlus, Users, type LucideIcon } from 'lucide-react';
import { HandSignature } from '@/components/icons/HandSignature';
import { RitaAvatar } from '@/components/RitaAvatar';
import { Link } from '@/lib/router-compat';
import ritaDay from '@/assets/rita-hero/rita-day.webp.asset.json';
import ritaShapeIntro from '@/assets/rita-hero/rita-shape-intro.png.asset.json';
import ritaShapeProperties from '@/assets/rita-hero/rita-shape-properties.png.asset.json';
import ritaShapeGroups from '@/assets/rita-hero/rita-shape-groups.png.asset.json';
import ritaShapeInquiries from '@/assets/rita-hero/rita-shape-inquiries.png.asset.json';
import ritaShapeClient from '@/assets/rita-hero/rita-shape-client.png.asset.json';
import ritaShapeSignature from '@/assets/rita-hero/rita-shape-signature.png.asset.json';
import { BrandLogo } from '@/components/social/BrandLogo';
import { PLATFORMS } from '@/components/landing/LogoTickers';
import { VisitorRitaChat } from './VisitorRitaChat';
import { GuestHomeMore } from './GuestHomeMore';

type Pose = 'standing' | 'reclining';
/** The WhatsApp logo in its own green, wherever a slide or a card shows its icon. */
const WhatsappMark = (({ className = '' }: { className?: string }) => <BrandLogo platform="whatsapp" size={28} className={className} />) as unknown as LucideIcon;
const MetaMark = (({ className = '' }: { className?: string }) => <BrandLogo platform="meta" size={28} className={className} />) as unknown as LucideIcon;
type Slide = { icon?: LucideIcon; kicker?: string; title: string; accent: string; text: string; chips?: string[]; finale?: boolean; accentColor?: string; badges?: ('whatsapp' | 'meta' | 'facebook')[]; whiteLogo?: boolean; noMark?: boolean; oneLine?: boolean; oneLineAccent?: boolean; titleColor?: string; lift?: number; textGap?: number; googleNote?: string; inline?: boolean; markColor?: string; fitFull?: boolean; dense?: boolean; light?: boolean; hot?: string; chipItems?: { label: string; icon: LucideIcon; color: string }[]; rita?: 'pointing'; art?: { src: string; shape?: string; pose: Pose; alt: string; side?: 'right'; w?: number; shift?: number } };

// Short enough to read in six seconds; prices are named once, on the last slide.
const intro: Slide = { light: true, kicker: 'נדל״ן. פשוט.', hot: 'מטורף!', oneLine: true, oneLineAccent: true, fitFull: true, titleColor: '#ff7a1a', title: 'המשרד שלך,', accent: 'על טייס אוטומטי.', accentColor: '#29a845', text: 'ריטה עונה, משווקת, מייצרת לך לידים וסוגרת לך פגישות.', chipItems: [
  { label: 'נכסים', icon: Home, color: '#f97316' }, { label: 'וואטסאפ', icon: WhatsappMark, color: '#25D366' }, { label: 'שיווק', icon: Megaphone, color: '#d22b2b' }, { label: 'חתימות', icon: HandSignature, color: '#111827' },
], art: { src: '/rita-hero/rita-intro.webp', shape: ritaShapeIntro.url, w: 349, pose: 'standing', alt: 'ריטה, סוכנת ה-AI של TORAFF' } };
const benefits: (Slide & { icon: LucideIcon; card: string; cardText: string })[] = [
  { icon: WhatsappMark, card: 'הוואטסאפ האישי, עם ריטה בפנים', cardText: 'ריטה עונה, מסננת ומתאמת בשמך, מהמספר שלך.', dense: true, oneLine: true, oneLineAccent: true, title: 'ריטה מנהלת בשבילך,', accent: 'את הוואטסאפ שלך.', accentColor: '#1fa855', markColor: '#1fa855', text: 'ריטה עונה ללקוחות שלך, מסננת, מחממת ומתאמת בשמך.\nהיא מאתרת קבוצות וואטסאפ, קובעת סיורים בנכסים עם לקוחות, מנהלת את היומן שלך ואת כל מערך הפרסום והשיווק בוואטסאפ 24/7.', badges: ['whatsapp'], whiteLogo: true, art: { src: '/rita-hero/rita-inquiries.webp', shape: ritaShapeInquiries.url, w: 319, pose: 'standing', alt: 'ריטה מחזיקה קובייה עם הלוגו של וואטסאפ' } },
  { icon: MetaMark, card: 'הוואטסאפ של ריטה, רשמי של מטא', cardText: 'קמפיינים ותפוצה רחבה בלי סיכון לחסימות.', title: 'הוואטסאפ של ריטה.', accent: 'קמפיינים בלי חסימות.', titleColor: '#0866FF', accentColor: '#d22b2b', oneLine: true, noMark: true, lift: 18, textGap: 68, text: 'מספר רשמי ומאושר של מטא. ריטה מייצגת את המשרד שלך, שולחת לתפוצה רחבה, עונה לתגובות ומחממת לידים, בשקיפות מלאה.', badges: ['meta'], art: { src: '/rita-hero/rita-official.webp', shape: '/rita-hero/rita-shape-official.png', w: 397, shift: 45, pose: 'standing', alt: 'ריטה מחזיקה קובייה עם הלוגו של מטא', side: 'right' } },
  { icon: Home, card: 'כל הנכסים שלך, מסודרים', cardText: 'ייבוא בקליק אחד וניהול נוח של כל תיק הנכסים.', oneLine: true, oneLineAccent: true, title: 'כל הנכסים.', accent: 'בקליק אחד.', accentColor: '#f97316', markColor: '#f97316', text: 'מייבאים את כל הנכסים שלכם מיד2 ומכל תוכנת ניהול אחרת בכמה קליקים, ומנהלים הכול במקום אחד עם אוטומציות מטורפות.', art: { src: '/rita-hero/rita-properties.webp', shape: ritaShapeProperties.url, w: 397, pose: 'standing', alt: 'ריטה מציגה קוביית זכוכית עם בית' } },
  { icon: Megaphone, card: 'קבוצות וואטסאפ ופייסבוק על אוטומט', cardText: 'ריטה כותבת, מפרסמת, עונה לתגובות ומחממת לידים.', oneLine: true, inline: true, titleColor: '#0866FF', title: 'הקבוצות', accent: 'עובדות בשבילך.', accentColor: '#25D366', noMark: true, text: 'ריטה כותבת פוסטים מושלמים לכל נכס, מפרסמת בקבוצות וואטסאפ ופייסבוק, עונה לתגובות ומייצרת לידים חמים מוכנים לשיחה.', art: { src: '/rita-hero/rita-groups.webp', shape: ritaShapeGroups.url, w: 396, shift: 33, pose: 'standing', alt: 'ריטה מחזיקה קוביות של פייסבוק, אינסטגרם ווואטסאפ', side: 'right' } },
  { icon: ClipboardList, card: 'יום עבודה בשליטה', cardText: 'משימות, סיורים ותזכורות שמסודרים בשבילך.', title: 'היום שלך,', accent: 'בשליטה מלאה.', accentColor: '#7c3aed', markColor: '#7c3aed', text: 'משימות, סיורים ותזכורות מסודרים מראש. אתה סוגר עסקאות.', googleNote: 'עם חיבור ליומן שלך בגוגל', art: { src: ritaDay.url, pose: 'reclining', alt: 'ריטה שוכבת ומחזיקה קוביית לוח שנה' } },
  { icon: Users, card: 'כרטיס לקוח אחד לכל הערוצים', cardText: 'וואטסאפ, מייל, פייסבוק ושיחות במסך אחד.', oneLine: true, oneLineAccent: true, title: 'לקוח אחד,', accent: 'כרטיס אחד.', accentColor: '#f97316', markColor: '#f97316', text: 'כל השיחות מכל הערוצים, בכרטיס אחד מול העיניים.', art: { src: '/rita-hero/rita-client.webp', shape: ritaShapeClient.url, w: 328, pose: 'standing', alt: 'ריטה מחזיקה קוביית כרטיס לקוח' } },
  { icon: HandSignature, card: 'חתימה דיגיטלית בלי ניירת', cardText: 'שליחת מסמכים לחתימה ומעקב אחר כל שלב.', oneLine: true, oneLineAccent: true, title: 'חתימה דיגיטלית', accent: 'בתוך דקות.', accentColor: 'hsl(var(--signature))', markColor: 'hsl(var(--signature))', text: 'בוחרים או יוצרים מסמך לחתימה, שולחים בוואטסאפ, הלקוח חותם מהנייד, וריטה עוקבת ומעדכנת אותך בכל שלב.', art: { src: '/rita-hero/rita-signature.webp', shape: ritaShapeSignature.url, w: 396, pose: 'standing', alt: 'ריטה מציגה קובייה עם מסמך ועט לחתימה דיגיטלית' } },
];
const finale: Slide = { finale: true, title: 'מתחילים?', accent: 'בלי מנוי ובלי התחייבות.', accentColor: '#29a845', text: '' };
const slides: Slide[] = [intro, ...benefits, finale].map(s => ({ ...s, light: true }));
/** The live guest home slides, shown read-only in the super admin tutorials area (brokers only mode). */
export const BROKER_GUEST_SLIDES = slides.map(s => ({ title: s.title, accent: s.accent, text: s.text, image: s.art?.src ?? null }));
/** One background color per slide, in slide order. */
export const SLIDE_COLORS = ['#f4f7fc', '#1f8f3a', '#0e7f96', '#2563eb', '#ea6a10', '#7c3aed', '#c2185b', '#c62828', '#334155'];
/** Every slide stays long enough to read; the last one, with the four actions, a little longer. */
export const slideDuration = (slide: number) => (slide === count - 1 ? 9000 : 6500);
// Each half repeats the logos enough to stay wider than the screen, so the loop never shows a gap.
const marquee = [...PLATFORMS, ...PLATFORMS, ...PLATFORMS];
const count = slides.length;
/** Google's colored G, bare: no circle behind it and no frame. */
function GoogleG() {
  return <svg aria-hidden="true" viewBox="0 0 48 48" className="h-6 w-6 shrink-0 sm:h-7 sm:w-7"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>;
}

/** The opening slide sits on a near white stage with soft touches of the site colors. */
const LIGHT_BG = 'radial-gradient(60% 50% at 85% 10%, rgb(41 168 69 / .10), transparent 70%), radial-gradient(50% 45% at 10% 90%, rgb(249 115 22 / .10), transparent 70%), radial-gradient(40% 40% at 55% 55%, rgb(210 43 43 / .06), transparent 70%), linear-gradient(165deg, #ffffff 0%, #f4f7fc 100%)';
const tile = 'flex min-h-[104px] flex-col items-center justify-center gap-2 rounded-2xl px-2 text-center text-[17px] font-bold shadow-lg ring-1 ring-black/5 transition hover:brightness-95 sm:text-xl';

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
    <div ref={banner} className="broker-guest-intro relative isolate overflow-hidden rounded-[24px] sm:rounded-[28px]" data-light={slides[active].light ? '' : undefined} style={{ background: slides[active].light ? LIGHT_BG : SLIDE_COLORS[active] }}>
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
          return <div key={i} role="group" aria-roledescription="שקופית" aria-hidden={clone || n !== active} aria-label={`${n + 1} מתוך ${count}`} style={{ containerType: 'inline-size', ...(s.light ? { color: '#0d2440' } : {}) }} className="[--slide-title-max:30px] sm:[--slide-title-max:48px] relative flex h-[460px] w-full shrink-0 flex-col overflow-hidden px-5 pt-7 sm:h-[510px] sm:px-10 sm:pt-10">
          <div className="relative z-10 min-h-0 flex-1">
            {/* Standing Rita floats with her own silhouette as the wrap shape, so each text line follows her contour. */}
            {standing && <img src={s.art!.src} alt={s.art!.alt} draggable={false} crossOrigin="anonymous"
              style={{ shapeOutside: `url(${s.art!.shape ?? s.art!.src})`, shapeMargin: '6px', shapeImageThreshold: 0.5, ...(s.art!.shift ? { marginRight: -s.art!.shift } : {}) }}
              className={`broker-guest-rita-float pointer-events-none h-[418px] w-auto max-w-none sm:-mt-4 sm:h-[474px] ${right ? 'float-right -ms-1 me-4' : 'float-left -me-3 ms-4'}`} />}
            <div className={reclining ? 'max-w-full sm:max-w-[46%]' : ''} style={s.kicker ? { marginTop: -15 } : s.lift ? { marginTop: -s.lift } : undefined}>
              {s.kicker && <>{/* The opening line sits in the exact center of the slide; an invisible copy keeps Rita and the heading where they are. */}<p aria-hidden="true" className="invisible mb-2 whitespace-nowrap text-[19px] font-black leading-tight sm:text-[28px]">{s.kicker}{s.hot && <> <span style={{ color: '#d22b2b' }}>{s.hot}</span></>}</p><p className="pointer-events-none absolute inset-x-0 -top-[15px] z-20 text-center whitespace-nowrap text-[19px] font-black leading-tight sm:text-[28px]" style={{ color: s.light ? '#0d2440' : '#ff4d4d' }}>{s.kicker}{s.hot && <> <span style={{ color: '#d22b2b' }}>{s.hot}</span></>}</p></>}
              <p className={`mt-1 font-extrabold leading-tight ${s.finale ? 'text-[30px] sm:text-5xl' : 'text-[clamp(21px,6.3vw,30px)] sm:text-5xl'}`}><span style={s.titleColor ? { color: s.titleColor } : undefined}>{s.title}</span>{s.inline ? ' ' : <br />}<span data-one-line={s.oneLine ? '' : undefined} style={s.accentColor ? { color: s.accentColor } : undefined} className={`${s.lift ? 'whitespace-nowrap' : ''} ${s.accentColor ? '' : 'text-guest-sun'}  ${s.finale ? 'text-[24px] sm:text-4xl' : ''}`}>{s.accent}</span></p>
              {s.text && <p style={s.textGap ? { marginTop: s.textGap } : undefined} className={`mt-3 whitespace-pre-line sm:text-[24px] text-[19px] leading-relaxed`}>{s.text}</p>}
              {s.googleNote && <p className="mt-2 flex items-center gap-2 text-[19px] font-bold sm:text-[24px]"><GoogleG />{s.googleNote}</p>}
              {s.chipItems && <div className="mt-4 grid max-w-[270px] grid-cols-2 gap-2 sm:max-w-sm">{s.chipItems.map(({ label, icon: ChipIcon, color }) => <span key={label} className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-white px-3.5 py-1.5 text-[14px] font-bold shadow-sm ring-1 ring-black/5 sm:text-lg" style={{ color: '#0d2440' }}>
                <ChipIcon className="h-5 w-5 shrink-0" strokeWidth={2.1} style={{ color }} aria-hidden="true" />{label}</span>)}</div>}
            </div>
            {/* The last slide: the four ways in, each with the icon and color it has everywhere else. */}
            {s.finale && <div className="mt-6 grid grid-cols-2 gap-3">
              <Link to="/auth?mode=signup" tabIndex={clone ? -1 : undefined} style={{ backgroundColor: '#29a845', color: '#ffffff', opacity: 1 }} className={tile}><UserPlus className="h-8 w-8" aria-hidden="true" />הרשמה חינם</Link>
              <button type="button" tabIndex={clone ? -1 : undefined} onClick={() => window.location.assign('/demo/broker/dashboard')} className={`${tile} bg-white text-[#0d2440]`}><Eye className="h-8 w-8 text-primary" aria-hidden="true" />חשבון הדגמה</button>
              <button type="button" tabIndex={clone ? -1 : undefined} onClick={() => setChat(true)} className={`${tile} bg-white text-[#0d2440]`}><RitaAvatar className="h-9 w-9" />דברו עם ריטה</button>
              <Link to="/faq" tabIndex={clone ? -1 : undefined} className={`${tile} bg-white text-[#0d2440]`}><CircleHelp className="h-8 w-8 text-primary" aria-hidden="true" />שאלות ותשובות</Link>
            </div>}
          </div>
          {reclining && <img src={s.art!.src} alt={s.art!.alt} width={1200} height={561} draggable={false} className="pointer-events-none absolute bottom-7 left-[2%] z-0 w-[96%] object-contain sm:bottom-8 sm:left-[3%] sm:w-[60%]" />}
        </div>; })}
        </div>
      </div>
      <div className="absolute inset-x-0 bottom-4 z-20 flex justify-center gap-2" role="tablist" aria-label="בחירת שקופית">
        {slides.map((_, i) => <button key={i} type="button" role="tab" aria-selected={active === i} aria-label={`שקופית ${i + 1}`} onClick={() => goTo(i)} style={slides[active].light ? { backgroundColor: active === i ? '#d22b2b' : 'rgb(13 36 64 / .22)' } : undefined} className={`h-2 rounded-full transition-all ${active === i ? 'w-6' : 'w-2'} ${slides[active].light ? '' : active === i ? 'bg-guest-sun' : 'bg-guest-on-stage/40'}`} />)}
      </div>
    </div>
    <div dir="ltr" className="broker-guest-strip overflow-hidden border-b border-border bg-background py-3" aria-label="תקשורת וניהול במקום אחד">
      <div className="broker-guest-track flex w-max" dir="ltr">{[0, 1].map(dup => <div key={dup} aria-hidden={dup === 1} className="flex shrink-0 items-center gap-8 pe-8">{marquee.map((platform, i) => <BrandLogo key={`${platform}-${i}`} platform={platform} size={26} />)}</div>)}</div>
    </div>
    <div className="grid sm:grid-cols-2">
      {benefits.map(({ icon: Icon, card, cardText }, index) => <button type="button" key={card} style={{ '--benefit-color': SLIDE_COLORS[index + 1] } as CSSProperties} data-tone={index} data-active={active === index + 1} aria-pressed={active === index + 1} onClick={() => { goTo(index + 1); banner.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }} className="broker-guest-benefit flex gap-4 px-5 py-5 text-right sm:px-7">
        <Icon className={`mt-1 h-7 w-7 shrink-0 ${Icon === HandSignature ? '!text-signature' : ''}`} aria-hidden="true" />
        <div><h2 className="text-xl font-bold text-foreground">{card}</h2><p className="mt-1 text-base leading-relaxed text-muted-foreground">{cardText}</p></div>
      </button>)}
    </div>
    <GuestHomeMore onRita={() => setChat(true)} />
    {chat && <VisitorRitaChat dialogOnly onClose={() => setChat(false)} />}
  </section>;
}
