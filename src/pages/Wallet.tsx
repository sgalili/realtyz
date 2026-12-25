import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from '@/lib/router-compat';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, ArrowDownLeft, ChevronDown, CreditCard, FileText, Plus, Wallet as WalletIcon, X } from 'lucide-react';
import { WalletAutoTopup } from '@/components/billing/WalletAutoTopup';
import { ACTION_META, fmtCompactCredits, fmtCredits, ilsToCredits, parseActionNote } from '@/lib/credits';
import { fmtILS } from '@/lib/formatCurrency';
import { supabase } from '@/integrations/supabase/client';
import { useCreditWallet } from '@/hooks/useSubscription';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { WalletTopUp } from '@/components/billing/WalletTopUp';
import { UsagePriceList } from '@/components/billing/UsagePriceListButton';
import { GrowSubscriptionPurchase } from '@/components/billing/GrowSubscriptionPurchase';
import { campaignCreditBreakdown } from '@/lib/campaignCreditBreakdown';
import { groupLedgerRows } from '@/lib/walletLedgerGroups';
import { cn } from '@/lib/utils';

type LedgerRow = {
  id: string; amount_ils: number; type: string; note: string | null; created_at: string; reference_id: string | null;
  tier: number | null; gross: number | null; extra_fee: number | null; dispute_status: string | null;
  listing_id: string | null; listing_title: string | null; listing_city: string | null; lead_name: string | null;
  campaign_breakdown?: { posts_created: number; groups_published: number };
  actor_id?: string | null; actor_name?: string | null;
  details?: { channel?: string; seconds?: number; minutes?: number; summary?: string } | null;
};
type Invoice = { order_id: string; paid_at: string | null; amount_ils: number; title: string; invoice_url: string | null; invoice_number: string | null; auto_topup: boolean };
type Card = { id: string; brand: string | null; last4: string | null; exp_month: number | null; exp_year: number | null; status: string; auto_recharge_enabled: boolean; recharge_amount: number; last_charge_error: string | null };

const TYPE_LABEL: Record<string, string> = {
  topup: 'הפקדה', launch_bonus: 'מתנת הצטרפות', referral_reward: 'תגמול הפניה', manual_adjustment: 'התאמה ידנית',
  usage_deduction: 'חיוב קרדיטים', affiliate_lead_charge: 'תשלום על פנייה', affiliate_lead_reward: 'תגמול שותף על פנייה',
  dispute_refund: 'החזר מחלוקת', action_charge: 'שימוש בפעולה',
};
/**
 * What a user sees in the wallet tables: no manual or system adjustments and no daily bonus refills.
 * The signup gift (25 credits by default) shows once, as "מתנת הצטרפות", on the date it was first given.
 */
function visibleLedger(rows: LedgerRow[]): LedgerRow[] {
  const isGift = (r: LedgerRow) => r.amount_ils > 0 && (r.type === 'launch_bonus' || (r.type === 'manual_adjustment' && /הצטרפות/.test(r.note ?? '')));
  const gifts = rows.filter(isGift);
  const gift = gifts[gifts.length - 1];
  const real = rows.filter((r) => r.type !== 'manual_adjustment' && r.type !== 'launch_bonus' && !/בונוס יומי/.test(r.note ?? ''));
  if (!gift) return real;
  const giftRow: LedgerRow = { ...gift, type: 'launch_bonus', note: 'מתנת הצטרפות', actor_id: null, actor_name: null };
  return [...real, giftRow].sort((a, b) => b.created_at.localeCompare(a.created_at));
}
const TIER_LABEL: Record<number, string> = { 1: 'טופס', 2: 'וואטסאפ עם ריטה', 3: 'שיחת טלפון' };
const DEPOSIT_TYPES = new Set(['topup', 'launch_bonus', 'referral_reward', 'manual_adjustment', 'dispute_refund']);
export const ils = (n: number) => fmtILS(n);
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
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  // Arriving from the dashboard credits (?topup=1) opens the top up section at once.
  const [topupOpen, setTopupOpen] = useState(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('topup') === '1');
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

  // Only real movements are shown: system adjustments and the daily bonus are hidden; the signup gift appears once.
  // Grow's tax invoice receipts of paid orders, matched to their deposit row by order or by time.
  const { data: invoices = [] } = useQuery({
    queryKey: ['wallet-invoices', ws], enabled: !!ws, staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)('get_my_payment_invoices');
      if (error) return [];
      return ((data ?? []) as Invoice[]).filter(i => !!i.invoice_url);
    },
  });
  const invoiceFor = (r: LedgerRow): Invoice | null => {
    if (r.type !== 'topup' || !invoices.length) return null;
    const byRef = invoices.find(i => i.order_id === r.reference_id);
    if (byRef) return byRef;
    const at = Date.parse(r.created_at);
    const near = invoices.filter(i => i.paid_at && Math.abs(Date.parse(i.paid_at) - at) < 15 * 60 * 1000).sort((a, b) => Math.abs(Date.parse(a.paid_at!) - at) - Math.abs(Date.parse(b.paid_at!) - at));
    return near[0] ?? null;
  };
  const invoiceLink = (inv: Invoice) => <a href={inv.invoice_url!} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()} className="inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-sm font-semibold text-primary hover:bg-muted"><FileText className="h-4 w-4" aria-hidden />חשבונית{inv.invoice_number ? ` ${inv.invoice_number}` : ''}<span className="text-xs font-normal text-muted-foreground">לצפייה והדפסה</span></a>;
  const visible = useMemo(() => visibleLedger(ledger), [ledger]);
  const deposits = useMemo(() => visible.filter((r) => r.amount_ils > 0 && DEPOSIT_TYPES.has(r.type)), [visible]);
  const payments = useMemo(() => visible.filter((r) => r.amount_ils < 0 || !DEPOSIT_TYPES.has(r.type)), [visible]);
  const locked = !!wallet?.lockedAt;

  const target = (r: LedgerRow) => [r.listing_title, r.listing_city].filter(Boolean).join(' · ') || r.lead_name || '—';
  const purpose = (r: LedgerRow) => {
    const a = parseActionNote(r.note);
    // Every charge names the action itself (for example "יצירת פוסט Facebook / Instagram"), whatever its ledger type.
    if (a && r.amount_ils < 0) return a.quantity !== 1 ? `${a.label} × ${a.quantity}` : a.label;
    if (r.amount_ils < 0 && r.details?.summary) return r.details.summary.split('\n')[0]!.slice(0, 80);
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
    return value ? <div className="mt-2 space-y-1 whitespace-normal text-sm text-muted-foreground"><p>יצירת {value.created} פוסטים · {value.creationCredits} קרדיטים</p><p>פרסום ב{value.published} קבוצות · כלול ללא חיוב נוסף</p><p className="font-semibold text-foreground">סך הכול: {value.totalCredits} קרדיטים</p></div> : null;
  };
  const credits = (ils: number) => `${ils > 0 ? '+' : ''}${fmtCredits(ilsToCredits(ils))}`;
  const amount = (ils: number) => (
    <span dir="ltr" className={`shrink-0 text-left font-bold tabular-nums ${ils < 0 ? 'text-destructive' : 'text-primary'}`}>
      {/* Users see credits only; shekels appear just in the page title. */}
      {credits(ils)}
    </span>
  );
  const who = (r: LedgerRow) => r.actor_name || (r.amount_ils > 0 ? 'המערכת' : 'ריטה');
  const length = (r: LedgerRow) => {
    const sec = Number(r.details?.seconds ?? 0);
    return sec > 0 ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')} דקות` : null;
  };
  // Full data of one movement, opened in place under its row.
  const detailList = (r: LedgerRow) => (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 bg-muted/30 px-4 py-3 text-sm">
      <dt className="text-muted-foreground">עבור</dt><dd>{purpose(r)}</dd>
      <dt className="text-muted-foreground">מתי</dt><dd>{when(r.created_at)}</dd>
      <dt className="text-muted-foreground">מי הפעיל</dt><dd>{who(r)}</dd>
      <dt className="text-muted-foreground">סכום</dt><dd dir="ltr" className="text-right font-bold">{credits(r.amount_ils)}</dd>
      {length(r) && <><dt className="text-muted-foreground">משך</dt><dd>{length(r)}{r.details?.minutes ? ` · חויבו ${r.details.minutes} דקות` : ''}</dd></>}
      {r.details?.summary && <><dt className="text-muted-foreground">תקציר</dt><dd className="whitespace-pre-wrap">{r.details.summary}</dd></>}
      <dt className="text-muted-foreground">סטטוס</dt><dd>{statusOf(r)}</dd>
      {r.listing_title && <><dt className="text-muted-foreground">נכס</dt><dd>{target(r)}</dd></>}
      {r.lead_name && <><dt className="text-muted-foreground">לקוח</dt><dd>{r.lead_name}</dd></>}
      {!!r.gross && <><dt className="text-muted-foreground">עלות הפנייה</dt><dd>{fmtCredits(ilsToCredits(r.gross))}</dd></>}
      {!!r.extra_fee && <><dt className="text-muted-foreground">שדות ושאלות נוספים</dt><dd>{fmtCredits(ilsToCredits(r.extra_fee))}</dd></>}
      {r.campaign_breakdown && <><dt className="text-muted-foreground">פירוט הקמפיין</dt><dd>{breakdown(r)}</dd></>}
      {r.note && !parseActionNote(r.note) && <><dt className="text-muted-foreground">הערה</dt><dd>{r.note}</dd></>}
      <dt className="text-muted-foreground">מזהה</dt><dd dir="ltr" className="text-right text-xs text-muted-foreground">{r.id}</dd>
    </dl>
  );
  const single = (r: LedgerRow, withTarget: boolean, nested = false) => {
    const status = statusOf(r);
    const sub = [withTarget && target(r) !== '—' ? target(r) : null, when(r.created_at), r.actor_name || null, status !== 'הושלם' ? status : null].filter(Boolean).join(' · ');
    const open = openRow === r.id;
    return (
      <li key={r.id}>
        <button type="button" aria-expanded={open} onClick={() => setOpenRow(open ? null : r.id)} className={cn('flex w-full items-start gap-3 py-3 text-right hover:bg-muted/40', nested ? 'pe-3 ps-6' : 'px-3')}>
          {iconFor(r)}
          <span className="min-w-0 flex-1">
            <span className="block break-words font-semibold leading-snug">{purpose(r)}</span>
            <span className="block text-sm text-muted-foreground">{sub}</span>
          </span>
          {amount(r.amount_ils)}
        </button>
        {invoiceFor(r) && <div className={cn('pb-3', nested ? 'ps-6' : 'ps-13 pe-3')}>{invoiceLink(invoiceFor(r)!)}</div>}
        {open && detailList(r)}
      </li>
    );
  };
  // Repeated actions of the same kind (one conversation, one campaign, one day) fold into one card that opens.
  const rows = (list: LedgerRow[], withTarget: boolean) => (
    <ul className="divide-y divide-border rounded-lg border bg-card">
      {list.length === 0 && <li className="p-6 text-center text-muted-foreground">אין תנועות עדיין</li>}
      {groupLedgerRows(list).map((g) => {
        if (g.rows.length === 1) return single(g.rows[0], withTarget);
        const first = g.rows[g.rows.length - 1], last = g.rows[0];
        const open = openGroup === g.key;
        const people = [...new Set(g.rows.map(who))].join(', ');
        return (
          <li key={g.key}>
            <button type="button" aria-expanded={open} onClick={() => setOpenGroup(open ? null : g.key)} className="flex w-full items-start gap-3 px-3 py-3 text-right hover:bg-muted/40">
              {iconFor(last)}
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 font-semibold leading-snug">{purpose(last)}<span className="rounded-full bg-muted px-1.5 text-xs font-bold text-muted-foreground">× {g.rows.length}</span><ChevronDown className={cn('h-4 w-4 text-muted-foreground transition-transform', open && 'rotate-180')} /></span>
                <span className="block text-sm text-muted-foreground">{when(first.created_at)} עד {when(last.created_at).split(' ').pop()} · {people}</span>
              </span>
              {amount(g.total)}
            </button>
            {open && <ul className="divide-y divide-border border-t bg-muted/10">{g.rows.map(r => single(r, withTarget, true))}</ul>}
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
        {(() => {
          // The daily bonus is renewed at midnight, Israel time: show when, with "מחר" only when that is another day.
          const nowIl = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Jerusalem' }));
          const next = new Date(nowIl); next.setHours(24, 0, 0, 0);
          const time = `${String(next.getHours()).padStart(2, '0')}:${String(next.getMinutes()).padStart(2, '0')}`;
          const renewAt = next.getDate() !== nowIl.getDate() ? `מחר ${time}` : time;
          const dailyEmpty = wallet.dailyBonus <= 0;
          // Once the welcome gift is used up, the tile shows the credits earned by inviting friends.
          const referral = ledger.filter(r => r.type === 'referral_reward' && r.amount_ils > 0).reduce((sum, r) => sum + r.amount_ils, 0);
          const tiles: { label: string; value: ReactNode; hint: string; tone: string; to?: string }[] = [
            { label: 'בונוס יומי', value: dailyEmpty ? <DailyRenewCountdown /> : fmtCredits(ilsToCredits(wallet.dailyBonus)), hint: dailyEmpty ? 'חידוש הבונוס' : `מתחדש ${renewAt}`, tone: 'text-primary' },
            wallet.welcomeBonus > 0
              ? { label: 'מתנת הצטרפות', value: fmtCredits(ilsToCredits(wallet.welcomeBonus)), hint: 'מתנה חד פעמית', tone: 'text-[#f97316]' }
              : { label: 'הזמנת חברים', value: fmtCredits(ilsToCredits(referral)), hint: referral > 0 ? 'התקבלו מחברים' : '20 קרדיטים על כל חבר', tone: 'text-[#ff5fa8]', to: '/referral' },
            { label: 'קרדיטים בתשלום', value: fmtCredits(ilsToCredits(wallet.paid)), hint: 'נצברים ולא פגים', tone: 'text-success' },
          ];
          return tiles.map(t => { const body = <>
            <p className="text-xs text-muted-foreground">{t.label}</p>
            <p className={`whitespace-nowrap text-base font-bold tabular-nums sm:text-xl ${t.tone}`}>{t.value}</p>
            <p className="text-[11px] leading-tight text-muted-foreground">{t.hint}</p>
          </>; return t.to
            ? <Link key={t.label} to={t.to} className="block rounded-xl border bg-card px-2 py-3 hover:bg-muted/40">{body}</Link>
            : <div key={t.label} className="rounded-xl border bg-card px-2 py-3">{body}</div>; });
        })()}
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
        <WalletTopUp />
      </section>}

      {/* The movements stay visible while topping up; only the price list takes their place. */}
      {!pricesOpen && <Tabs defaultValue="payments">
        <TabsList className="w-full">
          <TabsTrigger value="payments" className="flex-1">תשלומים ותנועות</TabsTrigger>
          <TabsTrigger value="deposits" className="flex-1">היסטוריית הפקדות</TabsTrigger>
        </TabsList>
        <TabsContent value="payments" className="mt-3">{rows(payments, true)}</TabsContent>
        <TabsContent value="deposits" className="mt-3">{rows(deposits, false)}</TabsContent>
      </Tabs>}
      <GrowSubscriptionPurchase />
      {savedGrowCard.data && !savedGrowCard.data.revoked_at && <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4"><span className="flex items-center gap-2"><CreditCard className="h-4 w-4" />{savedGrowCard.data.brand} · {savedGrowCard.data.last4}</span><Button variant="outline" disabled={revokeGrow.isPending} onClick={() => revokeGrow.mutate()}>ביטול הרשאת חיוב</Button></div>}
      {savedGrowCard.data && !savedGrowCard.data.revoked_at && <WalletAutoTopup card={{ brand: savedGrowCard.data.brand, last4: savedGrowCard.data.last4 }} />}


    </div>
  );
}

/** Live countdown, ticking every second, to the next midnight in Israel, when the daily bonus comes back. */
function DailyRenewCountdown() {
  const left = () => {
    const nowIl = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Jerusalem' }));
    const next = new Date(nowIl); next.setHours(24, 0, 0, 0);
    return Math.max(0, Math.floor((next.getTime() - nowIl.getTime()) / 1000));
  };
  const [secs, setSecs] = useState(left);
  useEffect(() => { const t = window.setInterval(() => setSecs(left()), 1000); return () => window.clearInterval(t); }, []);
  const pad = (n: number) => String(n).padStart(2, '0');
  return <span dir="ltr">{pad(Math.floor(secs / 3600))}:{pad(Math.floor(secs / 60) % 60)}:{pad(secs % 60)}</span>;
}
