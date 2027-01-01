import { useEffect, useRef, useState } from 'react';
import { Link } from '@/lib/router-compat';
import { Button } from '@/components/ui/button';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { ArrowLeft, Check } from 'lucide-react';
import { LANDING_COPY } from '@/lib/site/publicSiteContent';
import ScheduleDemoDialog from '@/components/landing/ScheduleDemoDialog';
import { cn } from '@/lib/utils';
import { BrandLogo } from '@/components/social/BrandLogo';


import { PlatformTicker, StackTicker } from '@/components/landing/LogoTickers';
import { PlatformBrand } from '@/components/branding/PlatformBrand';
import { useWhiteLabel } from '@/hooks/useWhiteLabel';
import imgPublishing from '@/assets/landing/card-publishing.jpg';
import imgOmnichannel from '@/assets/landing/card-omnichannel.jpg';
import imgVoice from '@/assets/landing/card-voice.jpg';
import imgCalendar from '@/assets/landing/card-calendar.jpg';
import imgAi from '@/assets/landing/card-ai.jpg';
import imgAnalytics from '@/assets/landing/card-analytics.jpg';
import imgAutoPost from '@/assets/landing/card-autopost.jpg';
import imgGoogleSync from '@/assets/landing/card-google-sync.jpg';
import imgMatchmaking from '@/assets/landing/card-matchmaking.jpg';


/* ────────────────────────────────────────────────────────────────
   TORAFF — דף נחיתה (RTL). פלטת הצבעים של האפליקציה בלבד:
   נייבי #0B2545, זהב #FFC800, לבן וקנבס אפור רך.
   ללא תגיות/פילים, ללא רקעים לאייקונים - כרטיסים עם תמונת רקע.
   ──────────────────────────────────────────────────────────────── */

const FEATURES = [
  {
    image: imgPublishing,
    title: 'ייבוא נכסים מיד2',
    body: 'מדביקים קישור מיד2 ובודקים את פרטי הנכס והתמונות המיובאים לפני המשך העבודה.',
  },
  {
    image: imgAutoPost,
    title: 'פרסום בפייסבוק מהענן',
    body: 'מכינים תוכן לנכס ומפרסמים לפייסבוק דרך החיבור הקיים, בהתאם להרשאות ולאחר אישור.',
  },
  {
    image: imgCalendar,
    title: 'משימות וסיורים',
    body: 'מרכזים משימות, מעקבים וסיורים של המשרד במקום אחד.',
  },
  {
    image: imgOmnichannel,
    title: 'חתימה דיגיטלית',
    body: 'מעלים מסמך, בוחרים לקוח ושולחים לחתימה לאחר אישור. עוקבים אחר מצב החתימה במערכת.',
  },
  {
    image: imgAutoPost,
    title: 'יצירת קמפיינים ופרסום אוטומטי',
    body: 'ריטה מסייעת בהכנת תוכן לנכס. בוחרים ערוץ ונמענים, עורכים ומאשרים לפני פרסום.',
  },
  {
    image: imgOmnichannel,
    title: 'שיחות מכל האפליקציות והרשתות',
    body: 'מרכזים שיחות מהערוצים המחוברים לצד פרטי הלקוח והיסטוריית המעקב.',
  },

  {
    image: imgVoice,
    title: 'ריטה בוואטסאפ ובהודעות קוליות',
    body: 'מבקשים מריטה מידע על העבודה במשרד ועזרה בהכנת תוכן ומשימות, בטקסט או בהודעה קולית.',
  },
  {
    image: imgGoogleSync,
    title: 'חיבור ליומן גוגל',
    body: 'מחברים את יומן גוגל מתוך ההגדרות ומשלבים פגישות וסיורים בניהול היום, לפי החיבור וההרשאות.',
  },
  {
    image: imgAi,
    title: 'ידע וכללי המשרד לריטה',
    body: 'מוסיפים לריטה ידע וכללי ניסוח של המשרד כדי לסייע בהכנת תוכן מתאים.',
  },
  {
    image: imgVoice,
    title: 'טיוטות ומעקב עם ריטה',
    body: 'ריטה מסייעת בבירור צרכים ובהכנת תשובות. בחצי אוטומט הטיוטות ממתינות לעריכה ולאישור שלכם.',
  },
  {
    image: imgMatchmaking,
    title: 'התאמת נכסים חכמה',
    body: 'משווים נכסים לדרישות של קונה או שוכר ובוחנים התאמות ופערים לפני פנייה ללקוח.',
  },
  {
    image: imgAnalytics,
    title: 'סיכומי שיחות ותובנות',
    body: 'נעזרים בסיכומי שיחות ובתובנות כדי לבדוק מה נאמר ולהחליט על משימת ההמשך.',
  },
  {
    image: imgOmnichannel,
    title: 'שליטה מלאה של המתווך',
    body: 'בודקים את הנמען ואת נוסח ההודעה לפני אישור שליחה. ריטה מסייעת בהכנה, וההחלטה נשארת אצלכם.',
  },
];


const WHATSAPP_POWERS = [
  'עיון בפרטי הלקוח ובהיסטוריית השיחות',
  'הכנת טיוטות הודעה לעריכה ולאישור',
  'בקשת עזרה מריטה בטקסט או בהודעה קולית',
  'ריכוז הערות ומשימות להמשך המעקב',
  'הכנת תוכן לנכסים ולקמפיינים',
  'אישור הנמען והנוסח לפני שליחה',
];

const INCLUDED = [
  'CRM לקוחות מלא',
  'תיבת שיחות מכל האפליקציות והרשתות',

  'ניהול נכסים ומלאי חי',
  'יצירת קמפיינים, תזמון ופרסום לפייסבוק ואינסטגרם',
  'עוזר AI בווטסאפ כולל הודעות קוליות',
  'סנכרון Gmail ויומן גוגל',
  'אוטומציות, סיכומי שיחה ואימון AI',
  'ייבוא נכסים מיד2',
  'פרסום בענן לעמודים וקבוצות בפייסבוק',
  'משימות, סיורים וחתימה דיגיטלית',
  'משתמשים וצוות',
];

function useCounter(target: number, ms = 700) {
  const [value, setValue] = useState(target);
  const raf = useRef<number | undefined>(undefined);
  const from = useRef(target);
  useEffect(() => {
    const start = performance.now();
    const startVal = from.current;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(Math.round(startVal + (target - startVal) * eased));
      if (t < 1) raf.current = requestAnimationFrame(tick);
      else from.current = target;
    };
    raf.current = requestAnimationFrame(tick);
    return () => { if (raf.current) cancelAnimationFrame(raf.current); };
  }, [target, ms]);
  return value;
}

function Reveal({ children, delay = 0, className }: { children: React.ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) { setShown(true); io.disconnect(); } },
      { threshold: 0.12 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delay}ms` }}
      className={cn(
        'will-change-transform transition-all duration-700 ease-out motion-reduce:transition-none',
        shown ? 'translate-y-0 scale-100 opacity-100' : 'translate-y-10 scale-[0.98] opacity-0',
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Landing sections (hero → FAQ) shared by the landing page and the broker post-signup welcome. */
export function LandingContent() {
  const FAQ = LANDING_COPY.faq;
  return (
    <>
      {/* ───────── Hero ───────── */}
      <section className="relative overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <div className="landing-aurora landing-aurora-a" />
          <div className="landing-aurora landing-aurora-b" />
          <div className="landing-grid absolute inset-0" />
        </div>

        <div className="mx-auto w-full max-w-6xl px-4 pb-3 pt-3 text-center sm:pt-5">
          <Reveal delay={80}>
            <h1 className="mx-auto max-w-4xl text-4xl font-extrabold leading-[1.15] tracking-tight sm:text-6xl">
              <span className="landing-title-gradient block">{LANDING_COPY.heading}</span>
              <span className="landing-gradient-text block">{LANDING_COPY.subheading}</span>
            </h1>
            <p className="mx-auto mt-5 max-w-3xl text-center text-base sm:text-xl leading-relaxed text-muted-foreground">
              {LANDING_COPY.description}
            </p>
          </Reveal>

          {/* Metric cards */}
          <div className="mx-auto mt-5 grid w-full max-w-4xl grid-cols-3 gap-2 sm:gap-3">
            {[
              { value: 'לקוחות', label: 'דרישות ושיחות בכרטיס אחד' },
              { value: 'נכסים', label: 'מלאי והתאמות ללקוחות' },
              { value: 'מעקב', label: 'משימות וסיורים' },
            ].map((m) => (
              <div
                key={m.value}
                className="rounded-2xl border border-border/60 bg-card p-2 sm:p-4 text-center shadow-xs"
              >
                <div className="text-xl sm:text-3xl font-extrabold tracking-tight text-primary">{m.value}</div>
                <div className="mt-1 text-xs sm:text-sm font-semibold leading-snug text-muted-foreground">{m.label}</div>
              </div>
            ))}
          </div>

          {/* Infrastructure trust row */}
          <div className="mt-5 pt-[10px]">
            <p className="text-sm font-extrabold tracking-widest text-muted-foreground">
              תשתית טכנולוגית
            </p>

            <div className="mt-2">
              <StackTicker />
            </div>
          </div>

        </div>
      </section>

      {/* ───────── All-in-One: מחליף את כל הכלים החיצוניים ───────── */}
      <section id="all-in-one" className="pb-2.5 pt-2">
        <div className="mx-auto w-full max-w-6xl px-4">
          <Reveal>
            <h2 className="landing-title-gradient text-center text-3xl font-extrabold tracking-tight sm:text-4xl">
              ניהול לקוחות ונכסים למתווכים
            </h2>
            <p className="mx-auto mt-4 max-w-3xl text-center text-lg text-muted-foreground">
              במקום לנהל את פרטי הנכס, דרישות הלקוח והמעקב בנפרד, מרכזים אותם ב־TORAFF. כרטיסי הלקוחות, הנכסים, השיחות והמשימות זמינים באותה סביבת עבודה בעברית.
            </p>
          </Reveal>

          <Reveal delay={140}>
            <div className="mt-10">
              <PlatformTicker />
            </div>
          </Reveal>


        </div>
      </section>


      <section className="pb-10 pt-4">
        <div className="mx-auto w-full max-w-6xl px-4 grid gap-5 sm:grid-cols-3">
          {LANDING_COPY.sections.map(section => (
            <Reveal key={section.title}>
              <article className="h-full rounded-2xl border border-border/70 bg-card p-5">
                <h2 className="text-xl font-extrabold text-primary">{section.title}</h2>
                <p className="mt-3 text-base leading-relaxed text-muted-foreground">{section.text}</p>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ───────── Features (image cards, no icons) ───────── */}
      <section id="features" className="pb-10 pt-0">
        <div className="mx-auto w-full max-w-6xl px-4">
          <Reveal>
            <h2 className="landing-title-gradient pt-[15px] text-center text-3xl font-extrabold tracking-tight sm:text-4xl">
              כל מה שמתווך צריך
            </h2>
          </Reveal>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f, i) => (
              <Reveal key={f.title} delay={(i % 3) * 90}>
                <article className="landing-card group relative h-full min-h-[11.5rem] overflow-hidden rounded-2xl border border-border/70 transition-transform duration-300 will-change-transform hover:-translate-y-1.5">
                  <img
                    src={f.image}
                    alt=""
                    aria-hidden
                    loading="lazy"
                    width={1024}
                    height={640}
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                  <div aria-hidden className="landing-card-veil absolute inset-0" />
                  <div className="relative flex h-full flex-col justify-end p-4">
                    <h3 className="text-lg font-extrabold text-white drop-shadow-sm transition-all duration-300 group-hover:text-[21px]">{f.title}</h3>
                    <p className="mt-1.5 text-[14px] leading-snug text-white/90 transition-all duration-300 group-hover:text-[17px]">{f.body}</p>
                  </div>

                </article>
              </Reveal>
            ))}
          </div>
        </div>
      </section>




      {/* ───────── WhatsApp super assistant ───────── */}
      <section id="whatsapp" className="relative overflow-hidden border-t border-border/60 py-10">
        <div aria-hidden className="landing-aurora landing-aurora-c pointer-events-none absolute inset-0 -z-10" />
        <div className="mx-auto grid w-full max-w-6xl items-center gap-10 px-4 lg:grid-cols-2">
          <Reveal>
            <div>
              <div className="flex items-center justify-start gap-3">
                <BrandLogo platform="whatsapp" size={40} className="shrink-0" />
                <h2 className="landing-title-gradient mt-4 text-3xl font-extrabold tracking-tight sm:text-4xl">
                  שיחות ומעקב בוואטסאפ
                </h2>
              </div>
              <p className="mt-2 text-base font-semibold text-muted-foreground">
                מחברים את הוואטסאפ מתוך הגדרות החיבורים.
              </p>
              <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
                מבקשים מריטה עזרה בטקסט או בהודעה קולית, בודקים את פרטי הלקוח
                ומכינים את הצעד הבא. שליחה ללקוח דורשת אישור לנמען ולנוסח.
              </p>
            </div>
          </Reveal>
          <Reveal delay={140}>
            <ul className="landing-card space-y-3 rounded-3xl border border-border/70 bg-card p-6 sm:p-8">
              {WHATSAPP_POWERS.map((p) => (
                <li key={p} className="flex items-start gap-3 text-[15px] leading-relaxed">
                  <Check className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                  <span>{p}</span>
                </li>
              ))}
            </ul>
          </Reveal>
        </div>
      </section>




      {/* ───────── Freemium ───────── */}
      <section id="free" className="border-t border-border/60 py-10">
        <div className="mx-auto w-full max-w-4xl px-4 text-center">
          <Reveal>
            <h2 className="landing-title-gradient text-3xl font-extrabold tracking-tight sm:text-4xl">התחלה והדגמה</h2>
            <p className="mx-auto mt-4 max-w-xl text-lg text-muted-foreground">
              ההרשמה חינם. מכירים את סביבת העבודה ובודקים אילו כלים וחיבורים מתאימים למשרד שלכם.
            </p>
          </Reveal>
          <Reveal delay={200}>

            <div className="mt-10 inline-block">
              <ScheduleDemoDialog>
                <Button size="lg" className="h-14 px-10 text-base font-extrabold shadow-2xl shadow-primary/25">
                  להדגמה בזום
                </Button>
              </ScheduleDemoDialog>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ───────── Pricing ───────── */}
      <div className="pb-5 text-center">
        <ScheduleDemoDialog>
          <Button size="lg" className="h-14 px-10 text-base font-extrabold shadow-2xl shadow-primary/25">
            להדגמה בזום
          </Button>
        </ScheduleDemoDialog>
      </div>
      <section className="border-t border-border/60 py-8 text-center">
        <div className="mx-auto max-w-3xl px-4">
          <h2 className="landing-title-gradient text-3xl font-extrabold">מחירים וקרדיטים</h2>
          <p className="mt-3 text-lg text-muted-foreground">פעולות בתשלום מחויבות בקרדיטים לפי המחירון המוצג לפני הביצוע. לחיבורים נפרדים עשויים להיות תנאים ותשלום נוספים.</p>
          <Link to="/commission-mechanism" className="mt-4 inline-block font-semibold underline">למחירים וקרדיטים</Link>
        </div>
      </section>


      {/* ───────── FAQ ───────── */}
      <section id="faq" className="border-t border-border/60 pb-10 pt-[30px]">
        <div className="mx-auto w-full max-w-3xl px-4">
          <Reveal>
            <h2 className="landing-title-gradient text-center text-3xl font-extrabold tracking-tight sm:text-4xl">
              שאלות נפוצות
            </h2>
          </Reveal>
          <Reveal delay={120}>
            <Accordion type="single" collapsible className="mt-10 w-full">
              {FAQ.map((item, i) => (
                <AccordionItem key={item.q} value={`faq-${i}`}>
                  <AccordionTrigger className="text-right text-base font-extrabold">
                    {item.q}
                  </AccordionTrigger>
                  <AccordionContent className="text-[15px] leading-relaxed text-muted-foreground">
                    {item.a}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </Reveal>
          <div className="mt-5 text-center">
            <ScheduleDemoDialog>
              <Button size="lg" className="h-14 px-10 text-base font-extrabold shadow-2xl shadow-primary/25">
                להדגמה בזום
              </Button>
            </ScheduleDemoDialog>
          </div>
        </div>
      </section>

    </>
  );
}

export default function Landing() {
  const { masterBrand } = useWhiteLabel();
  const platformName = masterBrand?.agency_name || 'TORAFF';
  return (
    <div dir="rtl" className="realtyz-landing min-h-screen bg-background text-foreground antialiased">
      {/* ───────── Nav ───────── */}
      <header className="relative z-30 bg-background/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-center px-4">
          <Link to="/" aria-label={platformName} className="mt-5">
            <PlatformBrand tagline className="h-[3.12rem]" />
          </Link>
        </div>
      </header>

      <LandingContent />


    </div>
  );
}
