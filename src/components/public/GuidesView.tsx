import { BookOpen, Calculator, Sparkles } from 'lucide-react';
import { GUIDES, guidePath, type Guide } from '@/lib/site/guides';
import { TOOL_PAGES, toolPath } from '@/lib/site/calculators';

// Broker guides. Plain markup only: the same view is sent in the server HTML for search engines.
const GREEN = { backgroundColor: '#16a34a', color: '#ffffff' } as const;

function Header() {
  return <header className="border-b border-border bg-card">
    <div className="mx-auto flex min-h-16 max-w-3xl items-center justify-between gap-3 px-4">
      <a href="/" className="text-2xl font-black italic tracking-tight" style={{ color: '#dc2626' }}>TORAFF</a>
      <a href="/auth?mode=signup" className="rounded-full px-4 py-2 text-sm font-bold" style={GREEN}>הצטרפות חינם</a>
    </div>
  </header>;
}

const dateHe = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('he-IL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jerusalem' });

function GuideList({ current }: { current?: string }) {
  return <ul className="space-y-2">
    {GUIDES.filter(g => g.slug !== current).map(g => <li key={g.slug}><a href={guidePath(g)} className="flex items-start gap-3 rounded-2xl border border-border bg-card p-4 hover:shadow-md">
      <BookOpen className="mt-0.5 h-5 w-5 shrink-0" style={{ color: '#06b6c4' }} aria-hidden />
      <span><span className="block font-bold">{g.title}</span><span className="block text-sm text-muted-foreground">{g.description}</span></span>
    </a></li>)}
  </ul>;
}

function SignupBox() {
  return <section className="space-y-3 rounded-2xl p-6 text-center" style={{ backgroundColor: '#f0fdf4' }}>
    <h2 className="text-xl font-bold">ריטה עושה את זה בשבילך</h2>
    <p className="text-sm text-muted-foreground">טוראף היא מערכת העבודה למתווכי נדל״ן: ריטה עונה ללקוחות בוואטסאפ, הנכסים נכנסים מיד2, והלקוחות מנוהלים במקום אחד.</p>
    <a href="/auth?mode=signup" className="inline-flex items-center gap-2 rounded-full px-6 py-3 text-base font-bold" style={GREEN}><Sparkles className="h-5 w-5" aria-hidden />הצטרפות חינם</a>
  </section>;
}

export function GuidePageView({ guide }: { guide: Guide }) {
  return <div dir="rtl" data-no-hero-wave className="min-h-[100dvh] bg-background text-foreground">
    <Header />
    <main className="mx-auto max-w-3xl space-y-8 px-4 py-8">
      <nav aria-label="פירורי לחם" className="text-xs text-muted-foreground"><a href="/" className="hover:underline">טוראף TORAFF</a> / <a href="/guides" className="hover:underline">מדריכים למתווכים</a></nav>
      <article className="space-y-6">
        <div className="space-y-2">
          <h1 className="text-3xl font-black leading-tight">{guide.title}</h1>
          <p className="text-lg text-muted-foreground">{guide.description}</p>
          <p className="text-xs text-muted-foreground">{`עודכן ב${dateHe(guide.updated)}`}</p>
        </div>
        {guide.sections.map(s => <section key={s.h} className="space-y-3">
          <h2 className="text-2xl font-bold">{s.h}</h2>
          {s.p?.map(t => <p key={t} className="leading-relaxed">{t}</p>)}
          {s.list && <ul className="list-disc space-y-1.5 pr-5 leading-relaxed">{s.list.map(t => <li key={t}>{t}</li>)}</ul>}
        </section>)}
        {guide.tool && <a href={guide.tool.href} className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4 font-bold hover:shadow-md"><Calculator className="h-5 w-5 shrink-0" style={{ color: '#16a34a' }} aria-hidden />{guide.tool.label}</a>}
        <section className="space-y-3">
          <h2 className="text-2xl font-bold">שאלות נפוצות</h2>
          {guide.faqs.map(f => <details key={f.q} className="rounded-2xl border border-border bg-card p-4">
            <summary className="cursor-pointer font-semibold">{f.q}</summary>
            <p className="mt-2 text-sm text-muted-foreground">{f.a}</p>
          </details>)}
        </section>
      </article>
      <SignupBox />
      <section className="space-y-3"><h2 className="text-lg font-bold">מדריכים נוספים</h2><GuideList current={guide.slug} /></section>
    </main>
  </div>;
}

export function GuidesIndexView() {
  return <div dir="rtl" data-no-hero-wave className="min-h-[100dvh] bg-background text-foreground">
    <Header />
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <h1 className="text-3xl font-black">מדריכים למתווכי נדל״ן</h1>
      <p className="text-lg text-muted-foreground">כל מה שמתווך צריך לדעת: ניהול לקוחות, מענה לפניות, וואטסאפ, הזמנת תיווך, בלעדיות ופרסום נכסים.</p>
      <GuideList />
      <section className="space-y-3"><h2 className="text-lg font-bold">מחשבונים חינמיים</h2>
        <div className="flex flex-wrap gap-2">{TOOL_PAGES.map(t => <a key={t.slug} href={toolPath(t)} className="rounded-full border border-border bg-card px-3 py-1.5 text-sm hover:bg-muted">{t.name}</a>)}</div>
      </section>
      <SignupBox />
    </main>
  </div>;
}
