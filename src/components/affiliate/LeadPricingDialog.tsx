import { useBrokersOnly } from '@/hooks/usePlatformMode';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import CommissionTierBadges from './CommissionTierBadges';
import LeftoverDiscountButton from './LeftoverDiscountButton';
import { RewardDialog } from './RewardDialog';
import { useAuth } from '@/hooks/useAuth';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { supabase } from '@/integrations/supabase/client';
import { type BrokerAffiliateListing, type MarketplaceListing } from '@/hooks/useAffiliate';
import { type LeadFormField } from '@/lib/leadTiers';
import { formatRentalPrice } from '@/lib/propertyPrice';
import { fmtILS } from '@/lib/formatCurrency';
import { closingFeeAmount } from '@/lib/closingFee';
import { closingLevelClass, closingRewardLevel } from '@/lib/leadPriceRanges';
import { partnerNetReward } from '@/lib/affiliatePlans';
import { useAffiliateLicense } from '@/hooks/useAffiliateLicense';
import type { ReactNode } from 'react';
import { useNavigate, useLocation } from '@/lib/router-compat';
import { ClipboardList, Phone, Trophy, Lock, Sparkles, ChevronDown } from 'lucide-react';
import { WhatsAppIcon } from '@/components/properties/WhatsAppIcon';
import { PricingCardHelp } from './PricingCardHelp';
import { LeadPricingHeatmap } from './LeadPricingHeatmap';
import type { RewardTypes } from './CommissionTierBadges';
import { useUserRole } from '@/hooks/useUserRole';

const FORM_TIER_LABEL = 'השארת פרטים בעמוד נחיתה';

type PricingListing = Pick<MarketplaceListing, 'listing_id' | 'broker_id' | 'property_title' | 'tier1_amount' | 'tier2_amount' | 'tier3_amount' | 'tier4_amount' | 'tier4_type'> & { tier3_type?: string };

type PricingDetails = {
  daily_lead_cap?: number | null;
  address?: string | null;
  city?: string | null;
  asking_price?: number | null;
  deal_type?: string | null;
  contact_options?: { questions?: string[]; questions_phone?: string[]; form_fields?: LeadFormField[]; lead_daily_limits?: import('@/lib/closingFee').LeadDailyLimits };
};

export function LeadPricingInfo({ listing, details, gross = false, closingOnly = false, rewardTypes, closingLevel }: { listing: PricingListing; details: PricingDetails; gross?: boolean; closingOnly?: boolean; rewardTypes?: RewardTypes; closingLevel?: number | null }) {
  const { user } = useAuth();
  const { level4Unlocked } = useAffiliateLicense();
  const { isSuperAdmin, roles } = useUserRole();
  const showAll = !user || isSuperAdmin || roles.some(role => ['managing_broker', 'lead_agent', 'agent'].includes(role));
  const knownZero = (key: keyof RewardTypes, amount: number) => rewardTypes?.[key] === false || (!rewardTypes && key !== 'closing' && amount === 0);
  const closingZero = rewardTypes?.closing === false || (!rewardTypes && level4Unlocked && Number(listing.tier4_amount) === 0);
  const options = details.contact_options ?? {};
  // Convert percentage agreements before applying the partner share; display ILS only.
  const closingBase = Math.max(0, Number(details.asking_price) || 0);
  const closingGrossShekels = listing.tier4_type === 'percent' ? (closingBase > 0 ? closingFeeAmount(Number(listing.tier4_amount), closingBase) : null) : Number(listing.tier4_amount);
  const closingNetShekels = closingGrossShekels == null ? null : Math.round(partnerNetReward(closingGrossShekels));
  // The closing trophy keeps the fee's own cold→hot color even when the amount itself
  // is licensed-broker only; an unknown level falls back to the gold closing tone.
  const closingColorClass = closingLevelClass(closingLevel ?? closingRewardLevel(listing.tier4_amount, listing.tier4_type, details.deal_type, details.asking_price));
  const rows = closingOnly ? [] : [
    { key: 'form' as const, label: FORM_TIER_LABEL, amount: listing.tier1_amount, questions: [] },
    { key: 'whatsapp' as const, label: 'ליד מסונן בווטסאפ', amount: listing.tier2_amount, questions: options.questions ?? [] },
    { key: 'phone' as const, label: 'ליד מסונן בשיחת טלפון', amount: listing.tier3_amount, questions: options.questions_phone ?? options.questions ?? [] },
  ].filter((row) => showAll || (rewardTypes ? rewardTypes[row.key] === true : Number(row.amount) > 0));
  const navigate = useNavigate();
  const location = useLocation();
  if (!user) {
    const join = () => navigate('/auth', { state: { returnTo: location.pathname + location.search, tab: 'signup' } });
    // Placeholder figures only: real amounts are never sent to guests.
    const guestRows = [
      ...rows.map((row) => ({ ...row, Icon: row.key === 'form' ? ClipboardList : row.key === 'whatsapp' ? WhatsAppIcon : Phone, tone: row.key === 'form' ? 'text-lead-form' : row.key === 'whatsapp' ? 'text-lead-whatsapp' : 'text-lead-phone', fake: row.key === 'form' ? '₪85' : row.key === 'whatsapp' ? '₪240' : '₪380' })),
    ];
    return <div className="space-y-4 text-base">
      <div className="space-y-4">
        {guestRows.map((row) => <Card key={row.key} className="relative rounded-2xl p-4 pt-12"><PricingCardHelp tier={row.key} title={row.label} className="absolute left-2 top-2 h-8 w-8 text-muted-foreground" />
          <Button type="button" variant="ghost" onClick={join} className="h-auto w-full justify-start gap-3 whitespace-normal p-0 text-start hover:bg-transparent">
            <row.Icon className={`h-8 w-8 shrink-0 ${knownZero(row.key, row.amount) ? 'lead-no-fee' : row.tone}`} />
            <span className="min-w-0 flex-1 text-lg font-bold leading-snug">{row.label}</span>
            {knownZero(row.key, row.amount) ? <bdi dir="ltr" className="lead-no-fee shrink-0 text-base">{fmtILS(0)}</bdi> : <span className="flex shrink-0 items-center gap-1"><bdi dir="ltr" aria-hidden className={`select-none text-2xl font-extrabold opacity-60 blur-xs ${row.tone}`}>{row.fake}</bdi><Lock className="h-4 w-4 text-muted-foreground" /></span>}
          </Button>
        </Card>)}
      </div>
      <LeadPricingHeatmap />
      <Button type="button" size="lg" onClick={join} className="h-14 w-full gap-2 rounded-2xl text-lg font-bold shadow-lg"><Sparkles className="h-5 w-5" />הצטרפו לצפייה במחירי הלקוחות</Button>
    </div>;
  }
  return <div className="space-y-4 text-base leading-relaxed">
    {rows.map((row) => <Card key={row.label} className="relative space-y-2 rounded-2xl p-4 pt-12"><PricingCardHelp tier={row.key} title={row.label} advertiser={gross} className="absolute left-2 top-2 h-8 w-8 text-muted-foreground" />
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="flex min-w-0 items-center gap-3 text-lg font-bold leading-snug">{row.key === 'form' ? <ClipboardList className={`h-8 w-8 shrink-0 ${knownZero(row.key, row.amount) ? 'lead-no-fee' : 'text-lead-form'}`} /> : row.key === 'whatsapp' ? <WhatsAppIcon className={`h-8 w-8 shrink-0 ${knownZero(row.key, row.amount) ? 'lead-no-fee' : 'text-lead-whatsapp'}`} /> : <Phone className={`h-8 w-8 shrink-0 ${knownZero(row.key, row.amount) ? 'lead-no-fee' : 'text-lead-phone'}`} />}{row.label}</h3>{knownZero(row.key, row.amount) ? <bdi dir="ltr" className="lead-no-fee ms-auto text-base font-bold">{fmtILS(0)}</bdi> : user && <bdi dir="ltr" className={`ms-auto shrink-0 text-2xl font-bold ${row.key === 'form' ? 'text-lead-form' : row.key === 'whatsapp' ? 'text-lead-whatsapp' : 'text-lead-phone'}`}>{row.key === 'phone' && listing.tier3_type === 'percent' ? closingBase > 0 ? fmtILS(gross ? closingFeeAmount(row.amount, closingBase) : partnerNetReward(closingFeeAmount(row.amount, closingBase))) : 'מחיר לא זמין' : fmtILS(gross ? row.amount : partnerNetReward(row.amount))}</bdi>}</div>
      {row.key === 'form' && <p className="text-muted-foreground">שדות הטופס שהגדיר המפרסם</p>}
      {row.questions.length ? <Collapsible><CollapsibleTrigger asChild><Button type="button" variant="ghost" className="group h-auto w-full justify-between gap-2 whitespace-normal px-0 py-2 text-start text-base text-muted-foreground"><span>שאלות הסינון של המפרסם</span><ChevronDown className="h-5 w-5 shrink-0 transition-transform motion-reduce:transition-none group-data-[state=open]:rotate-180" /></Button></CollapsibleTrigger><CollapsibleContent><ol className="list-inside list-decimal space-y-1">{row.questions.map((q, i) => <li key={`${i}:${q}`}>{q}</li>)}</ol></CollapsibleContent></Collapsible> : row.key !== 'form' ? <p className="text-muted-foreground">לא הוגדרו שאלות סינון</p> : null}
    </Card>)}
    {user && level4Unlocked && <section aria-label="עמלות סגירה">
      {Number(listing.tier4_amount) > 0 ? <Card className="relative space-y-2 rounded-2xl p-4 pt-12"><PricingCardHelp tier="closing" title="סגירת עסקה" advertiser={gross} className="absolute left-2 top-2 h-8 w-8 text-muted-foreground" /><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="flex items-center gap-2 text-lg font-bold"><Trophy className={`h-8 w-8 shrink-0 ${closingColorClass ?? 'text-lead-closing'}`} />סגירת עסקה · נטו לשותף</h3><bdi dir="ltr" className={`ms-auto shrink-0 text-2xl font-bold ${closingColorClass ?? 'text-lead-closing'}`}>{closingNetShekels == null ? 'מחיר לא זמין' : fmtILS(closingNetShekels)}</bdi></div></Card> : (showAll || rewardTypes?.closing || closingOnly) && <Card className="relative space-y-2 rounded-2xl p-4 pt-12"><PricingCardHelp tier="closing" title="סגירת עסקה" advertiser={gross} className="absolute left-2 top-2 h-8 w-8 text-muted-foreground" /><h3 className="flex items-center gap-3 text-lg font-bold"><Trophy className={`h-8 w-8 shrink-0 ${closingZero ? 'lead-no-fee' : 'text-lead-closing'}`} />סגירת עסקה{closingZero && <bdi dir="ltr" className="lead-no-fee text-base">{fmtILS(0)}</bdi>}</h3></Card>}
    </section>}
    {!rows.length && !closingOnly && !rewardTypes?.closing && <p className="text-muted-foreground">לא הוגדר מחירים לקוחות</p>}
    <LeadPricingHeatmap />
  </div>;
}

/** Dialog subtitle: full address and price instead of a generic "property" word. */
export function pricingSubtitle(title: string | null | undefined, details?: PricingDetails | null): string {
  const address = [details?.address, details?.city].map(v => (v ?? '').trim()).filter(Boolean).filter((v, i, a) => i === 0 || !a[0].includes(v)).join(', ');
  const price = formatRentalPrice(details?.asking_price, details?.deal_type);
  return [address || (title ?? '').trim(), price].filter(Boolean).join(' · ') || 'פרטי הנכס';
}

function LeadPricingDialogInner({ listing, referralId, children, readOnly = false, compact = true, gross = false, closingOnly = false, rewardTypes, closingLevel }: { listing: PricingListing; referralId?: string | null; children?: ReactNode; readOnly?: boolean; compact?: boolean; gross?: boolean; closingOnly?: boolean; rewardTypes?: RewardTypes; closingLevel?: number | null }) {
  const [open, setOpen] = useState(false);
  const { user } = useAuth();
  const workspaceId = useActiveWorkspaceOwnerId();
  const { level4Unlocked } = useAffiliateLicense();
  const query = useQuery({
    queryKey: ['affiliate-lead-pricing', listing.listing_id, user?.id, workspaceId, readOnly],
    enabled: open,
    staleTime: 0,
    queryFn: async () => {
      // Only the active workspace may supply an editable row; public info uses
      // the existing redacted public endpoint, never another owner's inventory.
      if (user && workspaceId && (listing.broker_id === workspaceId || gross)) {
        const { data, error } = await supabase.from('listings').select('*').eq('id', listing.listing_id).eq('workspace_owner_id', workspaceId).maybeSingle();
        if (!error && data && (readOnly || data.user_id === user.id)) return { editable: readOnly ? null : data as unknown as BrokerAffiliateListing, details: data as unknown as PricingDetails };
      }
      const { data, error } = await supabase.functions.invoke(`public-listing-view?id=${encodeURIComponent(listing.listing_id)}`, { method: 'GET' });
      if (error || !data?.property) throw new Error('Pricing unavailable');
      return { editable: null, details: data.property as PricingDetails };
    },
  });
  return <>
    <Button variant="ghost" className="h-auto justify-start border-0 bg-transparent px-0 py-1 shadow-none hover:bg-transparent" aria-label="מחירים לקוחות" title="תגמולים" onClick={(event) => { event.stopPropagation(); setOpen(true); }}>
      {children ?? <CommissionTierBadges tiers={{ tier1: listing.tier1_amount, tier2: listing.tier2_amount, tier3: listing.tier3_amount, tier4: Number(listing.tier4_amount ?? 0), tier4Type: listing.tier4_type ?? 'fixed' }} compact={compact} closingOnly={closingOnly} />}
    </Button>
    {query.data?.editable && open ? <RewardDialog listing={query.data.editable} open={open} onOpenChange={setOpen} /> : <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent dir="rtl" onClick={event => event.stopPropagation()} className="mx-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-1rem)] max-w-2xl overflow-y-auto overscroll-contain rounded-2xl bg-muted p-4 sm:p-6">
        <div className="flex min-w-0 flex-col gap-4"><DialogHeader className="px-5"><DialogTitle className="text-xl font-extrabold leading-snug">{level4Unlocked ? 'מחירי לקוחות ועמלות — התחייבות המפרסם' : 'מחירי לקוחות — התחייבות המפרסם'}</DialogTitle><DialogDescription className="text-base">{pricingSubtitle(listing.property_title, query.data?.details)}</DialogDescription></DialogHeader>
        {query.isLoading ? <p role="status">טוען פרטי מחירים…</p> : query.isError ? <div role="alert" className="space-y-2"><p>לא ניתן לטעון את פרטי המחירים כרגע.</p><Button variant="outline" onClick={() => void query.refetch()}>ניסיון נוסף</Button></div> : query.data ? <>
          <LeadPricingInfo listing={listing} details={query.data.details} gross={gross} closingOnly={closingOnly} rewardTypes={rewardTypes} closingLevel={closingLevel} />
          {user && referralId && <section className="border-t pt-4"><LeftoverDiscountButton referralId={referralId} inline /></section>}
        </> : null}
        </div>
      </DialogContent>
    </Dialog>}
  </>;
}
/** Brokers-only mode never shows rewards or commissions. */
export default function LeadPricingDialog(props: Parameters<typeof LeadPricingDialogInner>[0]) {
  const brokersOnly = useBrokersOnly();
  return brokersOnly ? null : <LeadPricingDialogInner {...props} />;
}
