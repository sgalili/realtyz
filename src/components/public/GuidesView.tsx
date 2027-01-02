import { Link } from '@/lib/router-compat';
import wordmark from '@/assets/toraff-wordmark.webp';
import { BookOpen, Calculator, Sparkles } from 'lucide-react';
import { GUIDES, guidePath, type Guide } from '@/lib/site/guides';
import { KnowledgeCenter } from '@/components/knowledge/KnowledgeCenter';
import { KNOWLEDGE_CATEGORIES } from '@/lib/site/knowledgeCategories';

// Broker guides. Plain markup only: the same view is sent in the server HTML for search engines.
const GREEN = { backgroundColor: '#16a34a', color: '#ffffff' } as const;

function Header() {
  return <header className="border-b border-border bg-card">
    <div className="mx-auto flex min-h-16 max-w-3xl items-center justify-between gap-3 px-4">
      <Link to="/" aria-label="TORAFF, דף הבית"><img src={wordmark} alt="TORAFF" width={1296} height={240} loading="eager" decoding="async" style={{ aspectRatio: '1296 / 240' }} className="block h-7 w-auto" /></Link>
      <Link to="/auth?mode=signup" className="rounded-full px-4 py-2 text-sm font-bold" style={GREEN}>הצטרפות חינם</Link>
    </div>
  </header>;
}

const dateHe = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('he-IL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jerusalem' });

/** Up to six more articles from the same group of the knowledge center. */
function GuideList({ current }: { current: Guide }) {
  const same = GUIDES.filter(g => g.slug !== current.slug && g.category === current.category);
  const list = (same.length ? same : GUIDES.filter(g => g.slug !== current.slug)).slice(0, 6);
  return <ul className="space-y-2">
    {list.map(g => <li key={g.slug}><Link to={guidePath(g)} className="flex items-start gap-3 rounded-2xl border border-border bg-card p-4 hover:shadow-md">
      <BookOpen className="mt-0.5 h-5 w-5 shrink-0" style={{ color: '#06b6c4' }} aria-hidden />
      <span><span className="block font-bold">{g.title}</span><span className="block text-sm text-muted-foreground">{g.description}</span></span>
    </Link></li>)}
  </ul>;
}

function SignupBox() {
  return <section className="space-y-3 rounded-2xl p-6 text-center" style={{ backgroundColor: '#f0fdf4' }}>
    <h2 className="text-xl font-bold">ריטה עושה את זה בשבילך</h2>
    <p className="text-sm text-muted-foreground">טוראף היא מערכת העבודה למתווכי נדל״ן: ריטה עונה ללקוחות בוואטסאפ, הנכסים נכנסים מיד2, והלקוחות מנוהלים במקום אחד.</p>
    <Link to="/auth?mode=signup" className="inline-flex items-center gap-2 rounded-full px-6 py-3 text-base font-bold" style={GREEN}><Sparkles className="h-5 w-5" aria-hidden />הצטרפות חינם</Link>
  </section>;
}

export function GuidePageView({ guide }: { guide: Guide }) {
  return <div dir="rtl" data-no-hero-wave className="min-h-[100dvh] bg-background text-foreground">
    <Header />
    <main className="mx-auto max-w-3xl space-y-8 px-4 py-8">
      <nav aria-label="פירורי לחם" className="text-xs text-muted-foreground"><Link to="/" className="hover:underline">טוראף TORAFF</Link> / <Link to="/guides" className="hover:underline">מרכז הידע למתווכים</Link></nav>
      <article className="space-y-6">
        <div className="space-y-2">
          <h1 className="text-3xl font-black leading-tight">{guide.title}</h1>
          <p className="text-lg text-muted-foreground">{guide.description}</p>
          <p className="text-xs text-muted-foreground">{`עודכן ב${dateHe(guide.updated)}`}</p>
        </div>
        {guide.table && <div className="overflow-x-auto rounded-2xl border border-border">
          <table className="w-full text-sm">
            <thead><tr className="bg-muted">{guide.table.cols.map((c, i) => <th key={i} scope="col" className="p-3 text-right font-bold" style={i === guide.table!.cols.length - 1 ? { color: '#16a34a' } : undefined}>{c}</th>)}</tr></thead>
            <tbody>{guide.table.rows.map(r => <tr key={r[0]} className="border-t border-border">{r.map((cell, i) => i === 0 ? <th key={i} scope="row" className="p-3 text-right font-semibold">{cell}</th> : <td key={i} className="p-3" style={i === r.length - 1 ? { color: '#15803d', fontWeight: 600 } : undefined}>{cell}</td>)}</tr>)}</tbody>
          </table>
        </div>}
        {guide.sections.map(s => <section key={s.h} className="space-y-3">
          <h2 className="text-2xl font-bold">{s.h}</h2>
          {s.p?.map(t => <p key={t} className="leading-relaxed">{t}</p>)}
          {s.list && <ul className="list-disc space-y-1.5 pr-5 leading-relaxed">{s.list.map(t => <li key={t}>{t}</li>)}</ul>}
        </section>)}
        {[...(guide.tool ? [guide.tool] : []), ...(guide.tools ?? [])].map(t => <Link key={t.href + t.label} to={t.href} className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4 font-bold hover:shadow-md">{t.href.startsWith('/tools') ? <Calculator className="h-5 w-5 shrink-0" style={{ color: '#16a34a' }} aria-hidden /> : <Sparkles className="h-5 w-5 shrink-0" style={{ color: '#16a34a' }} aria-hidden />}{t.label}</Link>)}
        <section className="space-y-3">
          <h2 className="text-2xl font-bold">שאלות נפוצות</h2>
          {guide.faqs.map(f => <details key={f.q} className="rounded-2xl border border-border bg-card p-4">
            <summary className="cursor-pointer font-semibold">{f.q}</summary>
            <p className="mt-2 text-sm text-muted-foreground">{f.a}</p>
          </details>)}
        </section>
      </article>
      <SignupBox />
      <section className="space-y-3"><h2 className="text-lg font-bold">{`עוד ב${KNOWLEDGE_CATEGORIES.find(c => c.key === guide.category)?.title ?? 'מרכז הידע'}`}</h2><GuideList current={guide} /><Link to="/guides" className="inline-block text-sm font-semibold text-primary underline underline-offset-2">לכל התכנים במרכז הידע</Link></section>
    </main>
  </div>;
}

export function GuidesIndexView() {
  return <div dir="rtl" data-no-hero-wave className="min-h-[100dvh] bg-background text-foreground">
    <Header />
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <h1 className="text-3xl font-black">מרכז הידע למתווכי נדל״ן</h1>
      <p className="text-lg text-muted-foreground">מדריכים מעשיים לכל שלב בעבודה: לקוחות ומכירה, שיווק נכסים, חוזים ורגולציה, מיסוי ומימון, וניהול משרד.</p>
      <KnowledgeCenter />
      <SignupBox />
    </main>
  </div>;
}
