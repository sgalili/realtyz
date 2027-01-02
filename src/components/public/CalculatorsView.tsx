import { Link } from '@/lib/router-compat';
import { FeaturedGuidesLinks } from './FeaturedGuidesLinks';
import { TOOL_GUIDES } from '@/lib/site/featuredGuides';
import wordmark from '@/assets/toraff-wordmark.webp';
import { useState, type ReactElement } from 'react';
import { Calculator, Home, Landmark, Percent, Sparkles } from 'lucide-react';
import { TOOL_PAGES, brokerCommission, mortgagePayment, purchaseTax, shekel, toolPath, type ToolPage, type ToolSlug } from '@/lib/site/calculators';

// Public calculators. Default values render on the server too, so search engines see a worked example.
const GREEN = { backgroundColor: '#16a34a', color: '#ffffff' } as const;
const ICONS: Record<ToolSlug, { icon: typeof Calculator; color: string }> = {
  commission: { icon: Percent, color: '#16a34a' },
  'purchase-tax': { icon: Landmark, color: '#f97316' },
  mortgage: { icon: Home, color: '#06b6c4' },
};

function Header() {
  return <header className="border-b border-border bg-card">
    <div className="mx-auto flex min-h-16 max-w-3xl items-center justify-between gap-3 px-4">
      <Link to="/" aria-label="TORAFF, דף הבית"><img src={wordmark} alt="TORAFF" width={1296} height={240} loading="eager" decoding="async" style={{ aspectRatio: '1296 / 240' }} className="block h-7 w-auto" /></Link>
      <Link to="/auth?mode=signup" className="rounded-full px-4 py-2 text-sm font-bold" style={GREEN}>הצטרפות חינם</Link>
    </div>
  </header>;
}

const num = (v: string) => { const n = Number(v.replace(/[^\d.]/g, '')); return Number.isFinite(n) ? n : 0; };
const fmt = (n: number) => n ? n.toLocaleString('en-US') : '';

function Field({ label, value, onChange, suffix }: { label: string; value: number; onChange: (n: number) => void; suffix?: string }) {
  // Keeps the typed text (so "4." survives while typing a decimal), numbers go up as they change.
  const [text, setText] = useState(fmt(value));
  return <label className="block space-y-1">
    <span className="text-sm font-semibold">{label}</span>
    <span className="flex items-center gap-2 rounded-xl border border-border bg-background px-3">
      <input inputMode="decimal" dir="ltr" className="h-11 w-full bg-transparent text-right text-lg tabular-nums outline-none" value={text} onChange={e => { const raw = e.target.value.replace(/[^\d.,]/g, ''); const n = num(raw); setText(raw.endsWith('.') ? raw : fmt(n) || raw); onChange(n); }} />
      {suffix && <span className="shrink-0 text-sm text-muted-foreground">{suffix}</span>}
    </span>
  </label>;
}

function Choice<T extends string>({ value, options, onChange }: { value: T; options: Array<[T, string]>; onChange: (v: T) => void }) {
  return <div className="grid grid-cols-2 gap-2">
    {options.map(([v, label]) => <button key={v} type="button" onClick={() => onChange(v)} className="h-10 rounded-xl border text-sm font-semibold" style={value === v ? { backgroundColor: '#16a34a', borderColor: '#16a34a', color: '#fff' } : undefined}>{label}</button>)}
  </div>;
}

function Result({ rows, main }: { rows: Array<[string, string]>; main: [string, string] }) {
  return <div className="space-y-2 rounded-2xl p-4" style={{ backgroundColor: '#f0fdf4' }}>
    {rows.map(([k, v]) => <div key={k} className="flex justify-between gap-3 text-sm"><span className="text-muted-foreground">{k}</span><span className="font-semibold tabular-nums">{v}</span></div>)}
    <div className="flex items-baseline justify-between gap-3 border-t border-border pt-2"><span className="font-bold">{main[0]}</span><span className="text-2xl font-black tabular-nums" style={{ color: '#16a34a' }}>{main[1]}</span></div>
  </div>;
}

function CommissionCalc() {
  const [deal, setDeal] = useState<'sale' | 'rent'>('sale');
  const [base, setBase] = useState(2_500_000);
  const [percent, setPercent] = useState(2);
  const [both, setBoth] = useState<'one' | 'both'>('one');
  const switchDeal = (d: 'sale' | 'rent') => { setDeal(d); if (d === 'rent') { setBase(6_000); setPercent(100); } else { setBase(2_500_000); setPercent(2); } };
  const r = brokerCommission(base, percent, both === 'both');
  return <div className="space-y-4">
    <Choice value={deal} onChange={switchDeal} options={[['sale', 'מכירה'], ['rent', 'השכרה']]} />
    <Field key={`b-${deal}`} label={deal === 'sale' ? 'מחיר הנכס' : 'שכר דירה חודשי'} value={base} onChange={setBase} suffix="₪" />
    <Field key={`p-${deal}`} label="אחוז העמלה" value={percent} onChange={setPercent} suffix="%" />
    <Choice value={both} onChange={setBoth} options={[['one', 'צד אחד'], ['both', 'שני הצדדים']]} />
    <Result rows={[['עמלה מכל צד', shekel(r.perSide)], ['לפני מע״מ', shekel(r.beforeVat)], ['מע״מ 18%', shekel(r.vat)]]} main={['סך הכל למתווך', shekel(r.total)]} />
  </div>;
}

function PurchaseTaxCalc() {
  const [price, setPrice] = useState(2_500_000);
  const [kind, setKind] = useState<'single' | 'additional'>('single');
  const r = purchaseTax(price, kind === 'single');
  return <div className="space-y-4">
    <Field label="מחיר הדירה" value={price} onChange={setPrice} suffix="₪" />
    <Choice value={kind} onChange={setKind} options={[['single', 'דירה יחידה'], ['additional', 'דירה נוספת']]} />
    <Result rows={r.rows.map(row => [`${shekel(row.from)} עד ${shekel(row.to)} (${+(row.rate * 100).toFixed(1)}%)`, shekel(row.tax)])} main={['מס רכישה', shekel(r.total)]} />
  </div>;
}

function MortgageCalc() {
  const [amount, setAmount] = useState(1_500_000);
  const [rate, setRate] = useState(4.5);
  const [years, setYears] = useState(25);
  const r = mortgagePayment(amount, rate, years);
  return <div className="space-y-4">
    <Field label="סכום המשכנתא" value={amount} onChange={setAmount} suffix="₪" />
    <Field label="ריבית שנתית" value={rate} onChange={setRate} suffix="%" />
    <Field label="תקופה" value={years} onChange={setYears} suffix="שנים" />
    <Result rows={[['סך הכל תשלומים', shekel(r.totalPaid)], ['סך הריבית', shekel(r.interest)]]} main={['החזר חודשי', shekel(r.monthly)]} />
  </div>;
}

const CALCS: Record<ToolSlug, () => ReactElement> = { commission: CommissionCalc, 'purchase-tax': PurchaseTaxCalc, mortgage: MortgageCalc };

function ToolLinks({ current }: { current?: ToolSlug }) {
  return <div className="grid gap-3 sm:grid-cols-3">
    {TOOL_PAGES.filter(t => t.slug !== current).map(t => { const I = ICONS[t.slug]; return <Link key={t.slug} to={toolPath(t)} className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4 hover:shadow-md">
      <I.icon className="h-6 w-6 shrink-0" style={{ color: I.color }} aria-hidden /><span className="font-bold">{t.name}</span>
    </Link>; })}
  </div>;
}

function SignupBox() {
  return <section className="space-y-3 rounded-2xl border border-border bg-card p-6 text-center">
    <h2 className="text-xl font-bold">מתווך? ריטה עובדת בשבילך</h2>
    <p className="text-sm text-muted-foreground">ריטה, העוזרת החכמה של טוראף, עונה ללקוחות בוואטסאפ, מייבאת את הנכסים שלך מיד2 ומנהלת את הלקוחות. בחינם.</p>
    <Link to="/auth?mode=signup" className="inline-flex items-center gap-2 rounded-full px-6 py-3 text-base font-bold" style={GREEN}><Sparkles className="h-5 w-5" aria-hidden />הצטרפות חינם</Link>
  </section>;
}

export function ToolPageView({ tool }: { tool: ToolPage }) {
  const Calc = CALCS[tool.slug];
  return <div dir="rtl" data-no-hero-wave className="min-h-[100dvh] bg-background text-foreground">
    <Header />
    <main className="mx-auto max-w-3xl space-y-8 px-4 py-8">
      <nav aria-label="פירורי לחם" className="text-xs text-muted-foreground"><Link to="/" className="hover:underline">טוראף TORAFF</Link> / <Link to="/tools" className="hover:underline">מחשבונים למתווכים</Link> / {tool.name}</nav>
      <section className="space-y-2">
        <h1 className="text-3xl font-black leading-tight">{tool.name}</h1>
        <p className="text-muted-foreground">{tool.intro}</p>
      </section>
      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6"><Calc /></section>
      <p className="text-xs text-muted-foreground">החישוב להערכה בלבד ואינו מהווה ייעוץ משפטי, מיסויי או פיננסי.</p>
      <section className="space-y-3">
        <h2 className="text-2xl font-bold">שאלות נפוצות</h2>
        {tool.faqs.map(f => <details key={f.q} className="rounded-2xl border border-border bg-card p-4">
          <summary className="cursor-pointer font-semibold">{f.q}</summary>
          <p className="mt-2 text-sm text-muted-foreground">{f.a}</p>
        </details>)}
      </section>
      {TOOL_GUIDES[tool.slug] && <section className="space-y-3"><h2 className="text-lg font-bold">להעמיק בנושא</h2><FeaturedGuidesLinks guides={TOOL_GUIDES[tool.slug]} more={false} /></section>}
      <SignupBox />
      <section className="space-y-3"><h2 className="text-lg font-bold">מחשבונים נוספים</h2><ToolLinks current={tool.slug} /></section>
    </main>
  </div>;
}

export function ToolsIndexView() {
  return <div dir="rtl" data-no-hero-wave className="min-h-[100dvh] bg-background text-foreground">
    <Header />
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <h1 className="text-3xl font-black">מחשבונים חינמיים למתווכי נדל״ן</h1>
      <p className="text-lg text-muted-foreground">עמלת תיווך, מס רכישה ומשכנתא. חישוב מהיר, בלי הרשמה.</p>
      <ToolLinks />
      <section className="space-y-3"><h2 className="text-lg font-bold">מדריכים מעשיים למתווכים</h2><FeaturedGuidesLinks /></section>
      <SignupBox />
    </main>
  </div>;
}
