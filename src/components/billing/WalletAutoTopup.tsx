import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2, RefreshCw } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { fmtCredits, ilsToCredits } from '@/lib/credits';
import { cn } from '@/lib/utils';

const AMOUNTS = [50, 100, 200, 500] as const;
const THRESHOLD_ILS = 2.5; // 10 credits
const TRIGGER_KEY = 'toraff:auto-topup-run';

type AutoTopup = { enabled: boolean; amount_ils: number; threshold_ils: number; last_status: string | null; last_attempt_at: string | null };

const db = supabase as unknown as { from: (t: string) => any; rpc: (f: string, a?: Record<string, unknown>) => any };

export function useAutoTopupSettings() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['wallet-auto-topup', user?.id], enabled: !!user?.id, staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await db.from('wallet_auto_topup').select('enabled,amount_ils,threshold_ils,last_status,last_attempt_at').eq('user_id', user!.id).maybeSingle();
      if (error) return null;
      return (data ?? null) as AutoTopup | null;
    },
  });
}

/** Asks the server to top up when the balance is low. The server rechecks everything and throttles; this only wakes it. */
export function useAutoTopupTrigger(balance: number, ready: boolean) {
  const settings = useAutoTopupSettings();
  const qc = useQueryClient();
  const enabled = !!settings.data?.enabled;
  const threshold = Number(settings.data?.threshold_ils ?? THRESHOLD_ILS);
  useEffect(() => {
    if (!ready || !enabled || balance > threshold) return;
    const last = Number(localStorage.getItem(TRIGGER_KEY) ?? 0);
    if (Date.now() - last < 30 * 60 * 1000) return;
    localStorage.setItem(TRIGGER_KEY, String(Date.now()));
    void supabase.functions.invoke('grow-payments', { body: { action: 'auto_topup_run' } }).then(({ data }) => {
      if (data?.started) toast.success('היתרה כמעט נגמרה, אז טענו את הארנק אוטומטית מהכרטיס השמור');
      void qc.invalidateQueries({ queryKey: ['wallet-auto-topup'] });
    });
  }, [ready, enabled, balance, threshold, qc]);
}

/** Inviting, opt-in card under the saved card: pick an amount, approve once, never run out mid-work. */
export function WalletAutoTopup({ card }: { card: { brand: string; last4: string } }) {
  const qc = useQueryClient();
  const settings = useAutoTopupSettings();
  const current = settings.data;
  const [amount, setAmount] = useState<number>(Number(current?.amount_ils ?? 100));
  const [confirming, setConfirming] = useState<'on' | 'off' | null>(null);
  const [editing, setEditing] = useState(false);
  useEffect(() => { if (current?.amount_ils) setAmount(Number(current.amount_ils)); }, [current?.amount_ils]);
  const save = useMutation({
    mutationFn: async (enabled: boolean) => {
      const { error } = await db.rpc('save_wallet_auto_topup', { _enabled: enabled, _amount_ils: amount });
      if (error) throw new Error(/no_saved_card/.test(error.message) ? 'צריך קודם כרטיס שמור' : 'השמירה נכשלה, נסו שוב');
      return enabled;
    },
    onSuccess: (enabled) => { setConfirming(null); setEditing(false); toast.success(enabled ? 'הטעינה האוטומטית פעילה' : 'הטעינה האוטומטית כובתה'); void qc.invalidateQueries({ queryKey: ['wallet-auto-topup'] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  if (settings.isLoading) return null;
  const credits = fmtCredits(ilsToCredits(amount));
  const on = !!current?.enabled;
  const picker = <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="סכום לטעינה אוטומטית">
    {AMOUNTS.map(a => <button key={a} type="button" role="radio" aria-checked={amount === a} onClick={() => setAmount(a)} className={cn('rounded-full border px-4 py-1.5 text-sm font-bold tabular-nums', amount === a ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted')}>₪{a}</button>)}
  </div>;
  const confirmOn = <div className="space-y-2 rounded-lg bg-muted/50 p-3 text-sm">
    <p>בכל פעם שנשארים פחות מעשרה קרדיטים, נחייב <b>₪{amount}</b> מכרטיס {card.brand} שמסתיים ב {card.last4} ונטען בערך {credits} קרדיטים. חשבונית נשלחת אליך אחרי כל טעינה, ואפשר לכבות בכל רגע.</p>
    <div className="flex gap-2"><Button className="btn-green-3d" disabled={save.isPending} onClick={() => save.mutate(true)}>{save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : `אישור והפעלה (₪${amount})`}</Button><Button variant="ghost" onClick={() => setConfirming(null)}>ביטול</Button></div>
  </div>;

  if (!on) return <section aria-label="טעינה אוטומטית" className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
    <div className="flex items-start gap-3">
      <RefreshCw className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
      <div className="min-w-0"><p className="font-bold">לא להיתקע בלי קרדיטים באמצע עבודה</p><p className="text-sm text-muted-foreground">הפעלת טעינה אוטומטית: כשהיתרה כמעט נגמרת, הארנק מתמלא לבד מהכרטיס השמור, וריטה ממשיכה לעבוד בשבילך.</p></div>
    </div>
    {picker}
    {confirming === 'on' ? confirmOn : <Button className="btn-green-3d" onClick={() => setConfirming('on')}>הפעלת טעינה אוטומטית של ₪{amount}</Button>}
  </section>;

  return <section aria-label="טעינה אוטומטית" className="space-y-3 rounded-xl border p-4">
    <div className="flex flex-wrap items-center gap-2">
      <RefreshCw className="h-4 w-4 text-success" aria-hidden />
      <span className="min-w-0 flex-1 text-sm"><b>טעינה אוטומטית פעילה:</b> ₪{Number(current!.amount_ils)} כשנשארים פחות מעשרה קרדיטים</span>
      {!editing && confirming !== 'off' && <><Button size="sm" variant="outline" onClick={() => setEditing(true)}>שינוי סכום</Button><Button size="sm" variant="ghost" onClick={() => setConfirming('off')}>כיבוי</Button></>}
    </div>
    {(current?.last_status === 'not_available' || current?.last_status === 'charge_not_confirmed') && <p className="text-xs text-muted-foreground">החיוב האוטומטי עוד לא זמין, ולא חויבת. בינתיים אפשר לטעון ידנית.</p>}
    {editing && <div className="space-y-2">{picker}<div className="flex gap-2"><Button size="sm" className="btn-green-3d" disabled={save.isPending || amount === Number(current!.amount_ils)} onClick={() => save.mutate(true)}>שמירת ₪{amount}</Button><Button size="sm" variant="ghost" onClick={() => { setEditing(false); setAmount(Number(current!.amount_ils)); }}>ביטול</Button></div></div>}
    {confirming === 'off' && <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/50 p-3 text-sm"><span className="min-w-0 flex-1">לכבות את הטעינה האוטומטית? הכרטיס נשאר שמור.</span><Button size="sm" className="btn-green-3d" disabled={save.isPending} onClick={() => save.mutate(false)}>כיבוי</Button><Button size="sm" variant="ghost" onClick={() => setConfirming(null)}>ביטול</Button></div>}
  </section>;
}
