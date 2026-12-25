import { useState, useSyncExternalStore } from 'react';
import { Check, Info, ListOrdered, X } from 'lucide-react';
import { Slider } from '@/components/ui/slider';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { getCreditsPerIls, subscribeCreditRate } from '@/lib/credits';
import { WALLET_BONUS_TIERS, WALLET_PACKAGE_MIN, WALLET_PACKAGE_MAX, walletPackage, validWalletPackage } from '../../../supabase/functions/_shared/walletPackage';

const fmt = (n: number) => n.toLocaleString('he-IL', { maximumFractionDigits: 2 });

/** Click-to-edit figure with confirm (V) and cancel (X). */
function EditableFigure({ label, display, initial, onConfirm, className }: { label: string; display: string; initial: string; onConfirm: (raw: string) => void; className?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  if (draft === null) {
    return <button type="button" aria-label={`עריכת ${label}`} title={`עריכת ${label}`} onClick={() => setDraft(initial)}
      className={`border-b border-dotted border-current tabular-nums ${className ?? ''}`}>{display}</button>;
  }
  const confirm = () => { onConfirm(draft); setDraft(null); };
  return <span className="inline-flex items-center gap-1">
    <Input autoFocus aria-label={label} className="h-9 w-32 text-center" dir="ltr" type="number" inputMode="decimal" step="0.01" value={draft}
      onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); confirm(); } if (e.key === 'Escape') setDraft(null); }} />
    <Button type="button" size="icon" variant="ghost" className="h-8 w-8 text-success" aria-label="אישור" onClick={confirm}><Check className="h-4 w-4" /></Button>
    <Button type="button" size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground" aria-label="ביטול" onClick={() => setDraft(null)}><X className="h-4 w-4" /></Button>
  </span>;
}

export function WalletPackageSelector({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const rate = useSyncExternalStore(subscribeCreditRate, getCreditsPerIls, getCreditsPerIls);
  const amount = Number(value);
  const valid = validWalletPackage(amount);
  const pkg = valid ? walletPackage(amount, rate) : null;
  const baseCredits = valid ? Math.round(amount * rate * 100) / 100 : 0;
  const bonusCredits = pkg ? Math.round((pkg.credits - baseCredits) * 100) / 100 : 0;
  // The four packages; 50 ₪ is the entry package, with no bonus and no label.
  const packages = WALLET_BONUS_TIERS.filter(tier => tier.amount >= 50 && tier.amount < WALLET_PACKAGE_MAX);
  return <section className="space-y-4 border-b border-border pb-5" aria-label="חבילת קרדיטים">
    <div className="grid grid-cols-2 gap-x-2 gap-y-[14px] sm:grid-cols-4" role="radiogroup" aria-label="חבילות קרדיטים">
      {packages.map(tier => {
        const on = valid && amount === tier.amount;
        const credits = walletPackage(tier.amount, rate).credits;
        return <button key={tier.amount} type="button" role="radio" aria-checked={on} onClick={() => onChange(String(tier.amount))}
          className={`relative rounded-xl border-2 px-3 pb-3 pt-4 text-center transition ${on ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50'}`}>
          {tier.percent > 0 && <span className="absolute -top-2.5 start-1/2 -translate-x-1/2 rtl:translate-x-1/2 whitespace-nowrap rounded-full bg-success px-2 py-0.5 text-[11px] font-bold text-white">{tier.percent}% בונוס</span>}
          <span className="block text-xl font-extrabold tabular-nums">{fmt(tier.amount)} ₪</span>
          <span className="block text-base text-muted-foreground tabular-nums">{fmt(credits)} קרדיטים</span>
          {credits > 0 && <span className="block text-xs text-muted-foreground tabular-nums">(1 קר׳ = {(Math.round((tier.amount * 1000) / credits) / 10).toLocaleString('he-IL')} אג׳)</span>}
        </button>;
      })}
    </div>
    <p className="flex items-start gap-2 text-sm text-muted-foreground"><Info className="mt-0.5 h-4 w-4 shrink-0" />תוקף הקרדיטים שנרכשים אינו פג.</p>
    <p className="flex items-start gap-2 text-sm text-muted-foreground"><ListOrdered className="mt-0.5 h-4 w-4 shrink-0" />כל פעולה משתמשת קודם בבונוס היומי, אחר כך במתנת ההצטרפות ובקרדיטים מהזמנת חברים, ורק בסוף בקרדיטים בתשלום.</p>
  </section>;
}
