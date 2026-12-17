import { useEffect, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, ArrowDownLeft, CreditCard, Plus, Wallet as WalletIcon, X } from 'lucide-react';
import { ACTION_META, fmtCompactCredits, fmtCredits, ilsToCredits, parseActionNote } from '@/lib/credits';
import { fmtILS } from '@/lib/formatCurrency';
import { supabase } from '@/integrations/supabase/client';
import { useCreditWallet } from '@/hooks/useSubscription';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { WalletTopUp } from '@/components/billing/WalletTopUp';
import { UsagePriceList } from '@/components/billing/UsagePriceListButton';
import { GrowSubscriptionPurchase } from '@/components/billing/GrowSubscriptionPurchase';
import { campaignCreditBreakdown } from '@/lib/campaignCreditBreakdown';

type LedgerRow = {
  id: string; amount_ils: number; type: string; note: string | null; created_at: string; reference_id: string | null;
  tier: number | null; gross: number | null; extra_fee: number | null; dispute_status: string | null;
  listing_id: string | null; listing_title: string | null; listing_city: string | null; lead_name: string | null;
  campaign_breakdown?: { posts_created: number; groups_published: number };
};
type Card = { id: string; brand: string | null; last4: string | null; exp_month: number | null; exp_year: number | null; status: string; auto_recharge_enabled: boolean; recharge_amount: number; last_charge_error: string | null };

const TYPE_LABEL: Record<string, string> = {
  topup: 'הפקדה', launch_bonus: 'בונוס הצטרפות', referral_reward: 'תגמול הפניה', manual_adjustment: 'התאמה ידנית',
  usage_deduction: 'שימוש בשירותים', affiliate_lead_charge: 'תשלום על פנייה', affiliate_lead_reward: 'תגמול שותף על פנייה',
  dispute_refund: 'החזר מחלוקת', action_charge: 'שימוש בפעולה',
};
const TIER_LABEL: Record<number, string> = { 1: 'טופס', 2: 'וואטסאפ עם ריטה', 3: 'שיחת טלפון' };
const DEPOSIT_TYPES = new Set(['topup', 'launch_bonus', 'referral_reward', 'manual_adjustment', 'dispute_refund']);
export const ils = (n: number) => fmtILS(n);
const money = (n: number) => fmtILS(n);
const when = (d: string) => new Date(d).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function Wallet() {
  const ws = useActiveWorkspaceOwnerId();
  const qc = useQueryClient();
  const savedGrowCard = useQuery({ queryKey: ['grow-saved-card', ws], enabled: !!ws, queryFn: async () => {
    const { data, error } = await supabase.from('grow_saved_cards').select('workspace_owner_id,last4,brand,revoked_at').eq('workspace_owner_id', ws!).maybeSingle();
    if (error) throw error;
    return data;
  }});
  const revokeGrow = useMutation({ mutationFn: async () => {
    const { error } = await supabase.rpc('revoke_grow_card_mandate');
    if (error) throw error;
  }, onSuccess: async () => { await qc.invalidateQueries({ queryKey: ['grow-saved-card'] }); toast.success('ההרשאה לחיובים עתידיים בוטלה'); }, onError: () => toast.error('ביטול ההרשאה נכשל') });
  const { data: wallet } = useCreditWallet();
  const [detail, setDetail] = useState<LedgerRow | null>(null);
  const [topupOpen, setTopupOpen] = useState(false);
  const [pricesOpen, setPricesOpen] = useState(false);
  // The hero "טעינת ארנק" button toggles the inline top-up section.
  useEffect(() => {
    const toggle = () => setTopupOpen(open => !open);
    const togglePrices = () => { setPricesOpen(open => !open); setTopupOpen(false); };
    window.addEventListener('wallet:toggle-topup', toggle);
    window.addEventListener('wallet:toggle-pricelist', togglePrices);
    return () => { window.removeEventListener('wallet:toggle-topup', toggle); window.removeEventListener('wallet:toggle-pricelist', togglePrices); };
  }, []);

  const { data: ledger = [] } = useQuery({
    queryKey: ['wallet-ledger', ws], enabled: !!ws,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_my_wallet_ledger' as any, { _limit: 500 });
      if (error) throw error;
      return (data ?? []) as LedgerRow[];
    },
  });
  const { data: cards = [] } = useQuery({
    queryKey: ['payment-methods', ws], enabled: !!ws,
    queryFn: async () => {
      const { data, error } = await (supabase.from as any)('payment_methods')
        .select('id, brand, last4, exp_month, exp_year, status, auto_recharge_enabled, recharge_amount, last_charge_error')
        .eq('workspace_owner_id', ws).order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as Card[];
    },
  });

  const deposits = useMemo(() => ledger.filter((r) => r.amount_ils > 0 && DEPOSIT_TYPES.has(r.type)), [ledger]);
  const payments = useMemo(() => ledger.filter((r) => r.amount_ils < 0 || !DEPOSIT_TYPES.has(r.type)), [ledger]);
  const locked = !!wallet?.lockedAt;

  const target = (r: LedgerRow) => [r.listing_title, r.listing_city].filter(Boolean).join(' · ') || r.lead_name || '—';
  const purpose = (r: LedgerRow) => {
    const a = parseActionNote(r.note);
    if (r.type === 'action_charge' && a) return a.quantity !== 1 ? `${a.label} × ${a.quantity}` : a.label;
    return r.tier ? `${TYPE_LABEL[r.type] ?? r.type} · ${TIER_LABEL[r.tier]}` : TYPE_LABEL[r.type] ?? r.note ?? r.type;
  };
  const iconFor = (r: LedgerRow) => {
    const a = parseActionNote(r.note);
    const m = a ? ACTION_META[a.key] : null;
    if (m) return <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${m.tone}`}><m.icon className="h-3.5 w-3.5" /></span>;
    return <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${r.amount_ils > 0 ? 'bg-success/15 text-success' : 'bg-muted text-muted-foreground'}`}>{r.amount_ils > 0 ? <ArrowDownLeft className="h-3.5 w-3.5" /> : <CreditCard className="h-3.5 w-3.5" />}</span>;
  };

  const statusOf = (r: LedgerRow) => ({ open: 'במחלוקת', pending: 'במחלוקת', accepted: 'הוחזר', refunded: 'הוחזר', rejected: 'הושלם' } as Record<string, string>)[r.dispute_status ?? ''] ?? 'הושלם';
  const breakdown = (r: LedgerRow) => {
    const value = campaignCreditBreakdown(r.campaign_breakdown);
    return value ? <div className="mt-2 space-y-1 whitespace-normal text-sm text-muted-foreground"><p>יצירת {value.created} פוסטים · {value.creationCredits} קרדיטים</p><p>פרסום ב־{value.published} קבוצות · כלול ללא חיוב נוסף</p><p className="font-semibold text-foreground">סך הכול: {value.totalCredits} קרדיטים</p></div> : null;
  };
  // One clear row per movement (fits a phone): icon, purpose, target and date, amount on the left.
  const rows = (list: LedgerRow[], withTarget: boolean) => (
    <ul className="divide-y divide-border rounded-lg border bg-card">
      {list.length === 0 && <li className="p-6 text-center text-muted-foreground">אין תנועות עדיין</li>}
      {list.map((r) => {
        const status = statusOf(r);
        const sub = [withTarget && target(r) !== '—' ? target(r) : null, when(r.created_at), status !== 'הושלם' ? status : null].filter(Boolean).join(' · ');
        return (
          <li key={r.id}>
            <button type="button" onClick={() => setDetail(r)} className="flex w-full items-start gap-3 px-3 py-3 text-right hover:bg-muted/40">
              {iconFor(r)}
              <span className="min-w-0 flex-1">
                <span className="block break-words font-semibold leading-snug">{purpose(r)}</span>
                <span className="block text-sm text-muted-foreground">{sub}</span>
                {breakdown(r)}
              </span>
              <span dir="ltr" className={`shrink-0 text-left font-bold tabular-nums ${r.amount_ils < 0 ? 'text-destructive' : 'text-primary'}`}>
                {r.amount_ils > 0 ? '+' : ''}{money(r.amount_ils)}
                <span className="block text-xs font-normal text-muted-foreground">{r.amount_ils > 0 ? '+' : ''}{fmtCredits(ilsToCredits(r.amount_ils))}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div dir="rtl" className="mx-auto max-w-5xl space-y-5 px-2 py-4 sm:px-4">
      {locked && (
        <div role="alert" className="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-4">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
          <div className="space-y-1">
            <p className="font-bold">החשבון מוגבל עד להסדרת התשלום</p>
            <p className="text-sm">
              {wallet?.lockReason === 'card_charge_pending'
                ? 'היתרה בארנק אזלה והחיוב בכרטיס השמור עדיין לא הושלם.'
                : 'היתרה בארנק אזלה ואין כרטיס אשראי שמור לחיוב אוטומטי.'}
              {' '}יש לטעון את הארנק כדי לחזור לפעילות מלאה.
            </p>
          </div>
        </div>
      )}

      {wallet && <section aria-label="יתרת הקרדיטים" className="grid grid-cols-3 gap-2 text-center">
        {([
          ['בונוס יומי', wallet.dailyBonus, 'מתאפס כל יום', 'text-primary'],
          ['מתנת הצטרפות', wallet.welcomeBonus, 'נשאר עד שמנצלים', 'text-[#f97316]'],
          ['קרדיטים בתשלום', wallet.paid, 'נצברים ולא פגים', 'text-success'],
        ] as const).map(([label, ils, hint, tone]) => <div key={label} className="rounded-xl border bg-card px-2 py-3">
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className={`text-2xl font-bold tabular-nums ${tone}`}>{fmtCredits(ilsToCredits(ils))}</p>
          <p className="text-[11px] text-muted-foreground">{hint}</p>
        </div>)}
        <p className="col-span-3 text-xs text-muted-foreground">כל פעולה משתמשת קודם בבונוס היומי, אחר כך במתנת ההצטרפות, ורק בסוף בקרדיטים בתשלום.</p>
      </section>}

      {!topupOpen && !pricesOpen && <div className="flex justify-center"><Button onClick={() => setTopupOpen(true)} className="btn-green-3d h-12 min-w-[200px] gap-2 rounded-full px-8 text-base font-bold"><Plus className="h-5 w-5" strokeWidth={2.5} />טעינת ארנק</Button></div>}

      {pricesOpen && <section aria-label="מחירון שימוש בקרדיטים" className="space-y-3 rounded-lg border bg-card p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold">מחירון שימוש בקרדיטים</h2>
          <Button variant="ghost" size="icon" aria-label="סגירת המחירון" onClick={() => setPricesOpen(false)}><X className="h-4 w-4" /></Button>
        </div>
        <UsagePriceList />
      </section>}

      {topupOpen && <section aria-label="טעינת ארנק" className="space-y-4 border-b border-border pb-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-lg font-bold"><WalletIcon className="h-5 w-5" />טעינת ארנק</h2>
          <Button variant="ghost" size="icon" aria-label="סגירת טעינת ארנק" onClick={() => setTopupOpen(false)}><X className="h-4 w-4" /></Button>
        </div>
        <WalletTopUp onCancel={() => setTopupOpen(false)} />
      </section>}

      {/* While topping up or reading the price list, the movements stay out of the way. */}
      {!topupOpen && !pricesOpen && <Tabs defaultValue="payments">
        <TabsList className="w-full">
          <TabsTrigger value="payments" className="flex-1">תשלומים ותנועות</TabsTrigger>
          <TabsTrigger value="deposits" className="flex-1">היסטוריית הפקדות</TabsTrigger>
        </TabsList>
        <TabsContent value="payments" className="mt-3">{rows(payments, true)}</TabsContent>
        <TabsContent value="deposits" className="mt-3">{rows(deposits, false)}</TabsContent>
      </Tabs>}
      <GrowSubscriptionPurchase />
      {savedGrowCard.data && !savedGrowCard.data.revoked_at && <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4"><span className="flex items-center gap-2"><CreditCard className="h-4 w-4" />{savedGrowCard.data.brand} · {savedGrowCard.data.last4}</span><Button variant="outline" disabled={revokeGrow.isPending} onClick={() => revokeGrow.mutate()}>ביטול הרשאת חיוב</Button></div>}

      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent dir="rtl">
          <DialogHeader><DialogTitle>פרטי תנועה</DialogTitle></DialogHeader>
          {detail && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">מועד</dt><dd>{when(detail.created_at)}</dd>
              <dt className="text-muted-foreground">סוג</dt><dd>{purpose(detail)}</dd>
              <dt className="text-muted-foreground">סטטוס</dt><dd>{statusOf(detail)}</dd>
              <dt className="text-muted-foreground">סכום</dt><dd dir="ltr" className="text-right font-bold">{ils(detail.amount_ils)}</dd>
              {detail.listing_title && <><dt className="text-muted-foreground">נכס</dt><dd>{target(detail)}</dd></>}
              {detail.lead_name && <><dt className="text-muted-foreground">ליד</dt><dd>{detail.lead_name}</dd></>}
              {!!detail.gross && <><dt className="text-muted-foreground">עלות הפנייה</dt><dd>{ils(detail.gross)}</dd></>}
              {!!detail.extra_fee && <><dt className="text-muted-foreground">שדות/שאלות נוספים</dt><dd>{ils(detail.extra_fee)}</dd></>}
              {detail.dispute_status && <><dt className="text-muted-foreground">מחלוקת</dt><dd>{detail.dispute_status}</dd></>}
              {detail.note && <><dt className="text-muted-foreground">הערה</dt><dd>{detail.note}</dd></>}
              {detail.campaign_breakdown && <><dt className="text-muted-foreground">פירוט הקמפיין</dt><dd>{breakdown(detail)}</dd></>}
              <dt className="text-muted-foreground">מזהה</dt><dd dir="ltr" className="text-right text-xs text-muted-foreground">{detail.id}</dd>
            </dl>
          )}
        </DialogContent>
      </Dialog>

    </div>
  );
}
