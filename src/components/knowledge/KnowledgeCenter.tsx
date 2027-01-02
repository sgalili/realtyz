import { Link } from '@/lib/router-compat';
import { useMemo, useState } from 'react';
import { BookOpen, Briefcase, Calculator, ChevronDown, GitCompareArrows, Landmark, Megaphone, Scale, Search, Users } from 'lucide-react';
import { GUIDES, guidePath, type Guide } from '@/lib/site/guides';
import { TOOL_PAGES, toolPath } from '@/lib/site/calculators';
import { KNOWLEDGE_CATEGORIES, type KnowledgeCategoryKey } from '@/lib/site/knowledgeCategories';

// The knowledge center: all guides, comparisons, articles and calculators in a few groups.
// Groups start folded so the page stays light; plain links, so search engines read every title.
const CATEGORY_LOOK: Record<KnowledgeCategoryKey, { icon: typeof Users; color: string }> = {
  clients: { icon: Users, color: '#f97316' },
  marketing: { icon: Megaphone, color: '#ff5fa8' },
  legal: { icon: Scale, color: '#2563eb' },
  finance: { icon: Landmark, color: '#16a34a' },
  office: { icon: Briefcase, color: '#7c3aed' },
  compare: { icon: GitCompareArrows, color: '#06b6c4' },
};

const normalize = (s: string) => s.replace(/[״"׳']/g, '').toLowerCase();

function ArticleLink({ guide }: { guide: Guide }) {
  return <li><Link to={guidePath(guide)} className="flex items-start gap-2 rounded-lg px-2 py-1.5 text-[15px] leading-6 hover:bg-muted">
    <BookOpen className="mt-1 h-4 w-4 shrink-0" style={{ color: '#06b6c4' }} aria-hidden />
    <span>{guide.title}</span>
  </Link></li>;
}

export function KnowledgeCenter() {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState<KnowledgeCategoryKey | null>(null);
  const q = normalize(query.trim());
  const found = useMemo(() => q ? GUIDES.filter(g => normalize(`${g.title} ${g.description}`).includes(q)) : [], [q]);
  const categories = active ? KNOWLEDGE_CATEGORIES.filter(c => c.key === active) : KNOWLEDGE_CATEGORIES;

  return <div className="space-y-5">
    <label className="relative block">
      <span className="sr-only">חיפוש במרכז הידע</span>
      <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="חיפוש נושא, למשל בלעדיות או מס רכישה"
        className="h-11 w-full rounded-full border border-border bg-card pr-9 pl-4 text-[16px] outline-none focus:ring-2 focus:ring-primary/30" />
    </label>

    {q ? <section className="space-y-2" aria-live="polite">
      <p className="text-sm text-muted-foreground">{found.length ? `נמצאו ${found.length} תכנים` : 'לא נמצאו תכנים. אפשר לנסות מילה אחרת.'}</p>
      <ul className="space-y-0.5">{found.map(g => <ArticleLink key={g.slug} guide={g} />)}</ul>
    </section> : <>
      <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
        <button type="button" aria-pressed={!active} onClick={() => setActive(null)} className={`h-8 shrink-0 rounded-full border px-3 text-sm font-medium ${!active ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card'}`}>הכול</button>
        {KNOWLEDGE_CATEGORIES.map(c => { const L = CATEGORY_LOOK[c.key]; const on = active === c.key; return (
          <button key={c.key} type="button" aria-pressed={on} onClick={() => setActive(on ? null : c.key)} className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm font-medium ${on ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card'}`}>
            <L.icon className="h-4 w-4" style={on ? undefined : { color: L.color }} aria-hidden />{c.title}
          </button>
        ); })}
      </div>

      {categories.map(c => {
        const L = CATEGORY_LOOK[c.key];
        const items = GUIDES.filter(g => g.category === c.key);
        if (!items.length) return null;
        return <section key={c.key} className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: `${L.color}1a` }}><L.icon className="h-5 w-5" style={{ color: L.color }} aria-hidden /></span>
            <div className="min-w-0">
              <h2 className="text-lg font-bold leading-6">{c.title} <span className="text-sm font-normal text-muted-foreground tabular-nums">({items.length})</span></h2>
              <p className="text-[13px] text-muted-foreground">{c.description}</p>
            </div>
          </div>
          <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
            {c.subcategories.map(sub => {
              const list = items.filter(g => (g.subcategory ?? c.subcategories[0]) === sub);
              if (!list.length) return null;
              return <details key={sub} className="group" open={!!active}>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 font-semibold [&::-webkit-details-marker]:hidden">
                  <span>{sub} <span className="text-sm font-normal text-muted-foreground tabular-nums">({list.length})</span></span>
                  <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
                </summary>
                <ul className="space-y-0.5 px-2 pb-3">{list.map(g => <ArticleLink key={g.slug} guide={g} />)}</ul>
              </details>;
            })}
          </div>
        </section>;
      })}

      {!active && <section className="space-y-2">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: '#16a34a1a' }}><Calculator className="h-5 w-5" style={{ color: '#16a34a' }} aria-hidden /></span>
          <h2 className="text-lg font-bold">מחשבונים חינמיים</h2>
        </div>
        <div className="flex flex-wrap gap-2">{TOOL_PAGES.map(t => <Link key={t.slug} to={toolPath(t)} className="rounded-full border border-border bg-card px-3 py-1.5 text-sm font-medium hover:bg-muted">{t.name}</Link>)}</div>
      </section>}
    </>}
  </div>;
}
