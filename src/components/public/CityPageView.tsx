import { Link } from '@/lib/router-compat';
import { FeaturedGuidesLinks } from './FeaturedGuidesLinks';
import wordmark from '@/assets/toraff-wordmark.webp';
import { Bot, Building2, CheckCircle2, Home, Megaphone, MessageCircle, Sparkles, Users } from 'lucide-react';
import { CITY_PAGES, cityFaqs, cityLabel, cityPath, type CityPage } from '@/lib/site/cityPages';
import type { CityMarket } from '@/lib/cityMarket.functions';

// Rendered on the server for search engines: plain links and markup only, nothing that reads the browser.
const FEATURES = [
  { icon: Bot, color: '#06b6c4', title: 'ריטה עונה ללקוחות', text: 'פניות מהמודעות מקבלות תשובה בוואטסאפ תוך שניות, גם בלילה ובשבת.' },
  { icon: Home, color: '#16a34a', title: 'הנכסים שלך מיד2', text: 'ייבוא אוטומטי עם תמונות, ועמוד מעוצב לכל נכס לשליחה בלחיצה.' },
  { icon: Users, color: '#f97316', title: 'CRM ללקוחות', text: 'קונים, מוכרים, שוכרים ומשכירים בכרטיס אחד, עם התאמת נכסים אוטומטית.' },
  { icon: Megaphone, color: '#dc2626', title: 'קמפיינים וקבוצות', text: 'פרסום לקבוצות פייסבוק ווואטסאפ, הודעות ותזכורות בלי עבודה ידנית.' },
];

const GREEN = { backgroundColor: '#16a34a', color: '#ffffff' } as const;
const price = (n: number | null) => n ? `₪${n.toLocaleString('en-US')}` : null;

function Header() {
  return <header className="border-b border-border bg-card">
    <div className="mx-auto flex min-h-16 max-w-5xl items-center justify-between gap-3 px-4">
      <Link to="/" aria-label="TORAFF, דף הבית"><img src={wordmark} alt="TORAFF" width={1296} height={240} loading="eager" decoding="async" style={{ aspectRatio: '1296 / 240' }} className="block h-7 w-auto" /></Link>
      <Link to="/auth?mode=signup" className="rounded-full px-4 py-2 text-sm font-bold" style={GREEN}>הצטרפות חינם</Link>
    </div>
  </header>;
}

function CityLinks({ current }: { current?: string }) {
  return <nav aria-label="ערים" className="flex flex-wrap gap-2">
    {CITY_PAGES.filter(c => c.slug !== current).map(c => <Link key={c.slug} to={cityPath(c)} className="rounded-full border border-border bg-card px-3 py-1.5 text-sm hover:bg-muted">{cityLabel(c)}</Link>)}
  </nav>;
}

export function CityPageView({ city, market }: { city: CityPage; market: CityMarket | null }) {
  const name = cityLabel(city);
  const faqs = cityFaqs(city);
  return <div dir="rtl" data-no-hero-wave className="min-h-[100dvh] bg-background text-foreground">
    <Header />
    <main className="mx-auto max-w-5xl space-y-10 px-4 py-8">
      <nav aria-label="פירורי לחם" className="text-xs text-muted-foreground"><Link to="/" className="hover:underline">טוראף TORAFF</Link> / <Link to="/brokers" className="hover:underline">מתווכים לפי עיר</Link> / {name}</nav>
      <section className="space-y-4 text-center">
        <h1 className="text-3xl font-black leading-tight sm:text-4xl">{`מערכת עבודה למתווכי נדל״ן ב${name}`}</h1>
        <p className="mx-auto max-w-2xl text-lg text-muted-foreground">{`הנכסים שלך ב${name}, הלקוחות והפניות במקום אחד. ריטה, העוזרת החכמה, עונה ללקוחות בוואטסאפ ואתה רק מאשר.`}</p>
        <Link to="/auth?mode=signup" className="inline-flex items-center gap-2 rounded-full px-6 py-3 text-base font-bold" style={GREEN}><Sparkles className="h-5 w-5" aria-hidden />הצטרפות חינם</Link>
        <p className="text-xs text-muted-foreground">בלי מנוי ובלי כרטיס אשראי</p>
      </section>

      {market && market.listings > 0 && <section aria-label={`שוק התיווך ב${name}`} className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-border bg-card p-4 text-center"><Home className="mx-auto h-6 w-6" style={{ color: '#16a34a' }} aria-hidden /><p className="mt-1 text-2xl font-black tabular-nums">{market.listings.toLocaleString('en-US')}</p><p className="text-sm text-muted-foreground">{`נכסים של מתווכים ב${name}`}</p></div>
        <div className="rounded-2xl border border-border bg-card p-4 text-center"><Building2 className="mx-auto h-6 w-6" style={{ color: '#f97316' }} aria-hidden /><p className="mt-1 text-2xl font-black tabular-nums">{market.offices.toLocaleString('en-US')}</p><p className="text-sm text-muted-foreground">מתווכים ומשרדים בעיר</p></div>
      </section>}

      <section className="space-y-4">
        <h2 className="text-2xl font-bold">{`מה מקבל מתווך ב${name}`}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {FEATURES.map(f => <div key={f.title} className="flex gap-3 rounded-2xl border border-border bg-card p-4">
            <f.icon className="h-6 w-6 shrink-0" style={{ color: f.color }} aria-hidden />
            <div><h3 className="font-bold">{f.title}</h3><p className="text-sm text-muted-foreground">{f.text}</p></div>
          </div>)}
        </div>
      </section>

      {market && market.published.length > 0 && <section className="space-y-4">
        <h2 className="text-2xl font-bold">{`נכסים שפורסמו ב${name}`}</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {market.published.map(l => <Link key={l.id} to={`/properties/${l.id}`} className="overflow-hidden rounded-2xl border border-border bg-card hover:shadow-md">
            {l.image ? <img src={l.image} alt={l.title} loading="lazy" className="aspect-[4/3] w-full object-cover" /> : <div className="flex aspect-[4/3] items-center justify-center bg-muted"><Home className="h-8 w-8 text-muted-foreground" aria-hidden /></div>}
            <div className="space-y-1 p-3">
              {price(l.price) && <p className="text-lg font-black tabular-nums">{price(l.price)}</p>}
              <p className="truncate text-sm font-semibold">{l.title}</p>
              <p className="text-xs text-muted-foreground">{[l.rooms ? `${l.rooms} חדרים` : null, l.sqm ? `${l.sqm} מ״ר` : null, l.neighborhood].filter(Boolean).join(' · ')}</p>
            </div>
          </Link>)}
        </div>
      </section>}

      <section className="space-y-3">
        <h2 className="text-2xl font-bold">שאלות נפוצות</h2>
        {faqs.map(f => <details key={f.q} className="rounded-2xl border border-border bg-card p-4">
          <summary className="cursor-pointer font-semibold">{f.q}</summary>
          <p className="mt-2 text-sm text-muted-foreground">{f.a}</p>
        </details>)}
      </section>

      <section className="space-y-3 rounded-2xl p-6 text-center" style={{ backgroundColor: '#f0fdf4' }}>
        <h2 className="text-2xl font-bold">מתחילים היום, בחינם</h2>
        <ul className="mx-auto max-w-md space-y-1 text-right text-sm">
          {['20 קרדיטים בהצטרפות ועוד 5 בכל יום', 'הנכסים שלך נכנסים לבד', 'ריטה מתחילה לענות ללקוחות מהיום הראשון'].map(t => <li key={t} className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: '#16a34a' }} aria-hidden />{t}</li>)}
        </ul>
        <Link to="/auth?mode=signup" className="inline-flex items-center gap-2 rounded-full px-6 py-3 text-base font-bold" style={GREEN}><MessageCircle className="h-5 w-5" aria-hidden />הצטרפות חינם</Link>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold">מדריכים מעשיים למתווכים</h2>
        <FeaturedGuidesLinks />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold">מתווכים בערים נוספות</h2>
        <CityLinks current={city.slug} />
      </section>
    </main>
  </div>;
}

export function CityIndexView() {
  return <div dir="rtl" data-no-hero-wave className="min-h-[100dvh] bg-background text-foreground">
    <Header />
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <h1 className="text-3xl font-black">מערכת למתווכי נדל״ן בכל הארץ</h1>
      <p className="text-lg text-muted-foreground">בחרו עיר, וראו מה TORAFF וריטה עושות בשביל מתווכים באזור שלכם.</p>
      <CityLinks />
      <Link to="/auth?mode=signup" className="inline-flex items-center gap-2 rounded-full px-6 py-3 text-base font-bold" style={GREEN}><Sparkles className="h-5 w-5" aria-hidden />הצטרפות חינם</Link>
    </main>
  </div>;
}
