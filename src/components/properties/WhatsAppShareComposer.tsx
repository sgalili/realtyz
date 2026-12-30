import { PersonalWhatsAppGate } from '@/components/profile/PersonalWhatsAppGate';
import { getPersonalWaProfile } from '@/lib/personalWhatsAppSetup.functions';
import { sendViaOfficialWaba } from '@/lib/officialWa';
import { useEffect, useMemo, useState } from 'react';
import { Textarea } from '@/components/ui/textarea';
import { sendRecord } from '@/lib/propertySendHistory';
import type { BuyerProperty } from '@/lib/buyerMatching';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Loader2, Send } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { usePlatformSettings } from '@/hooks/usePlatformSettings';
import { Button } from '@/components/ui/button';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { ActivityModeCubes } from '@/components/campaigns/ActivityModeCubes';
import { IdentityAvatar } from '@/components/campaigns/IdentityAvatar';
import { AutomationAvatar } from '@/components/AutomationAvatar';
import { WhatsAppChatPreview, type ChatPreviewAttachment } from './WhatsAppChatPreview';
import { getPersonalWaAccounts } from '@/lib/personalWhatsAppAccounts.functions';
import { launchPersonalWaCampaign } from '@/lib/personalWhatsAppCampaign.functions';
import { personalWaContactId } from '@/lib/personalWhatsAppCampaignPolicy';
import { activityChoiceLabel, activityChoiceToFollowup, type ActivityChoice } from '@/lib/activityMode';
import { leadModePatch, type RitaMode } from '@/lib/ritaMode';
import { ritaIdentityPatch } from '@/lib/ritaIdentity';
import { buildPropertyShareMessage, buildMultiPropertyShareMessage, resultLabel } from '@/lib/propertyShare';
import { waMeLink } from '@/lib/officialWa';
import { cn } from '@/lib/utils';
import { formatPhoneDisplay } from '@/lib/formatPhone';
import { OFFICIAL_WABA_PHONE } from '@/lib/officialWa';
import type { PreparedPropertyShare } from '@/lib/propertyShareTemplate';

type Channel = 'personal' | 'official';
type Identity = 'self' | 'rita';
const TO_RITA_MODE: Record<ActivityChoice['mode'], RitaMode> = { alert: 'off', semi: 'semi', auto: 'autopilot' };

/** Same phone in every stored shape, to find the client card. */
function phoneVariants(raw: string): string[] {
  const d = raw.replace(/\D/g, '');
  const local = d.startsWith('972') ? `0${d.slice(3)}` : d;
  const intl = local.startsWith('0') ? `972${local.slice(1)}` : d;
  return [...new Set([local, intl, `+${intl}`])].filter(Boolean);
}

/**
 * Property sharing in WhatsApp: through which WhatsApp (mine or Rita's official), in whose name, how the
 * conversation continues (the same three cubes used everywhere), and a real WhatsApp screen preview. Nothing
 * leaves before the green confirmation.
 */
export function WhatsAppShareComposer({ prepared, preparing, recipientName, recipientPhone, officialPreview, officialUnavailable, onSendOfficial, onDone, stickySend = false }: {
  /** Inside a panel: the green send button stays pinned at the bottom left. */
  stickySend?: boolean;
  prepared: PreparedPropertyShare[];
  preparing: boolean;
  recipientName: string;
  recipientPhone: string;
  officialPreview: string | null;
  officialUnavailable: string | null;
  onSendOfficial: () => Promise<boolean>;
  onDone: () => void;
}) {
  const { user } = useAuth();
  const workspace = useActiveWorkspaceOwnerId();
  const { settings, update } = usePlatformSettings();
  const readAccounts = useServerFn(getPersonalWaAccounts);
  const launch = useServerFn(launchPersonalWaCampaign);
  const accounts = useQuery({ queryKey: ['personal-wa-accounts', user?.id], enabled: !!user, staleTime: 60000, retry: false, queryFn: () => readAccounts() });
  const personalAccount = accounts.data?.find(a => !a.secondary && a.status === 'connected') ?? accounts.data?.find(a => a.status === 'connected') ?? null;
  const [channel, setChannel] = useState<Channel>('personal');
  const [identity, setIdentity] = useState<Identity>('self');
  const [followup, setFollowup] = useState<ActivityChoice>({ mode: 'semi', identity: 'self' });
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const effectiveIdentity: Identity = channel === 'official' ? 'rita' : identity;

  const phoneKey = recipientPhone.replace(/\D/g, '');
  const lead = useQuery({
    queryKey: ['share-recipient-lead', workspace, phoneKey],
    enabled: !!workspace && phoneKey.length >= 9,
    staleTime: 60000,
    queryFn: async () => {
      const { data } = await supabase.from('leads').select('id, full_name, profile_picture_url').eq('workspace_owner_id', workspace!).in('phone_number', phoneVariants(recipientPhone)).limit(1).maybeSingle();
      return data as { id: string; full_name: string | null; profile_picture_url: string | null } | null;
    },
  });
  // The client as WhatsApp shows them: the card's name and photo, else the photo from WhatsApp itself.
  const contactName = lead.data?.full_name?.trim() || recipientName.trim() || recipientPhone || 'הלקוח';
  const readProfile = useServerFn(getPersonalWaProfile);
  const localPhone = (() => { const d = phoneKey.startsWith('972') ? `0${phoneKey.slice(3)}` : phoneKey; return /^05\d{8}$/.test(d) ? d : null; })();
  const waAvatar = useQuery({
    queryKey: ['share-recipient-wa-avatar', workspace, localPhone],
    enabled: !!workspace && !!localPhone && lead.isFetched && !lead.data?.profile_picture_url,
    staleTime: 600000,
    retry: false,
    queryFn: async () => (await readProfile({ data: { workspace: workspace!, phone: localPhone! } }).catch(() => null))?.avatarUrl ?? null,
  });
  const contactAvatar = lead.data?.profile_picture_url || waAvatar.data || null;
  // Official WhatsApp: within 24 hours of the client's last message a free message may go out; otherwise only an approved template.
  const serviceWindow = useQuery({
    queryKey: ['official-wa-window', lead.data?.id],
    enabled: !!lead.data?.id,
    staleTime: 60000,
    queryFn: async () => {
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const { data } = await supabase.from('messages').select('created_at').eq('lead_id', lead.data!.id).eq('direction', 'inbound').eq('platform', 'whatsapp').eq('metadata->>source', 'meta_wa_webhook').gte('created_at', since).order('created_at', { ascending: false }).limit(1).maybeSingle();
      return (data as { created_at: string } | null)?.created_at ?? null;
    },
  });
  const windowOpen = !!serviceWindow.data;
  const brokerFirst = String((user?.user_metadata as { full_name?: string } | undefined)?.full_name ?? '').trim().split(/\s+/)[0] || 'המתווך';

  // A client from the cards: Rita writes the message for this buyer (saved property details against the buyer's requirements, honest gaps, a viewing or feedback question). The broker edits it; the TORAFF link is added at the end.
  const single = prepared.length === 1 ? prepared[0] : null;
  const asBuyerProperty = (p: PreparedPropertyShare): BuyerProperty => ({ id: p.r.localId ?? p.r.key, source: p.r.localId ? 'crm' : String(p.r.source), title: p.r.title, address: p.r.address, city: p.r.city,
    neighborhood: p.r.neighborhood ?? null, price: p.r.price, rooms: p.r.rooms, sqm: p.r.size_sqm, property_type: p.r.property_type, deal_type: p.r.listing_type, photos: p.r.photos ?? [], url: p.r.url,
    attributes: (p.r.raw?.attributes as Record<string, unknown>) ?? {}, description: p.r.description ?? null, last_seen_at: null } as unknown as BuyerProperty);
  const [draft, setDraft] = useState<string | null>(null);
  const [drafting, setDrafting] = useState(false);
  const leadId = lead.data?.id ?? null;
  useEffect(() => {
    setDraft(null);
    if (!leadId || !single) return;
    let cancelled = false;
    setDrafting(true);
    const r = single.r;
    void supabase.functions.invoke('draft-property-share', { body: { lead_id: leadId, style: 'buyer_match', listing_id: r.localId ?? undefined,
      property: { title: r.title, price: r.price, city: r.city, neighborhood: r.neighborhood, address: r.address, rooms: r.rooms, sqm: r.size_sqm, floor: r.floor, attributes: r.raw?.attributes, description: r.description } } })
      .then(({ data }) => { if (!cancelled && typeof data?.draft === 'string' && data.draft.trim()) setDraft(data.draft.trim()); })
      .catch(() => undefined)
      .finally(() => { if (!cancelled) setDrafting(false); });
    return () => { cancelled = true; };
  }, [leadId, single?.url]); // eslint-disable-line react-hooks/exhaustive-deps

  const personalText = useMemo(() => {
    if (!prepared.length) return '';
    if (draft && single) {
      const lines = draft.split('\n');
      const withRita = (channel === 'official' ? 'rita' : identity) === 'rita' ? [lines[0], `כאן ריטה, העוזרת הדיגיטלית של ${brokerFirst}.`, ...lines.slice(1)] : lines;
      return `${withRita.join('\n')}\n\n${single.url}`;
    }
    const name = recipientName.trim() || null;
    const base = prepared.length === 1 ? buildPropertyShareMessage(prepared[0].r, prepared[0].url, name) : buildMultiPropertyShareMessage(prepared, name);
    if ((channel === 'official' ? 'rita' : identity) !== 'rita') return base;
    const [first, ...rest] = base.split('\n');
    return [first, `כאן ריטה, העוזרת הדיגיטלית של ${brokerFirst}.`, ...rest].join('\n').replace('שאני חושב ש', 'ש');
  }, [prepared, recipientName, identity, brokerFirst, channel, draft, single]);
  const officialFree = channel === 'official' && windowOpen;
  const text = channel === 'official' ? (officialFree ? personalText : officialPreview ?? '') : personalText;
  const attachments: ChatPreviewAttachment[] = prepared.map(p => ({
    image: p.r.photos?.[0] ?? null,
    title: resultLabel(p.r),
    subtitle: [p.r.city, p.r.price ? `₪${p.r.price.toLocaleString('he-IL')}` : null].filter(Boolean).join(' · ') || null,
    domain: (() => { try { return new URL(p.url).host; } catch { return 'toraff.co.il'; } })(),
  }));
  const phoneOk = !!personalWaContactId(recipientPhone);
  const blocked = preparing || drafting || !text || !phoneOk || (channel === 'official' && !officialFree && !!officialUnavailable);

  /** The conversation continues as chosen: saved on the client card (mode and name) when the client exists. */
  async function applyFollowup() {
    if (!lead.data?.id) return;
    await supabase.from('leads').update(leadModePatch(TO_RITA_MODE[followup.mode]) as never).eq('id', lead.data.id);
    if (followup.mode !== 'alert') await update(ritaIdentityPatch(settings.extra, `lead:${lead.data.id}`, followup.identity)).catch(() => undefined);
  }

  async function send() {
    setSending(true);
    try {
      if (officialFree) {
        const sent = await sendViaOfficialWaba({ phone_number: personalWaContactId(recipientPhone)!.replace(/@c\.us$/, ''), lead_id: lead.data?.id ?? null, message: personalText });
        if (!sent.ok) throw new Error(sent.error || 'השליחה מהוואטסאפ של ריטה נכשלה');
        toast.success(`הנכס נשלח אל ${contactName} מהוואטסאפ של ריטה`);
      } else if (channel === 'official') {
        if (!(await onSendOfficial())) return;
      } else if (personalAccount && workspace) {
        const id = personalWaContactId(recipientPhone)!;
        const outcome = await launch({ data: { workspace, ...(personalAccount.secondary ? { accountId: personalAccount.id } : {}), batch: crypto.randomUUID(), kind: 'contact', targets: [{ id, name: contactName }], message: personalText, acknowledged: true, immediate: true, followup: activityChoiceToFollowup(followup) } });
        if (!outcome.accepted && !outcome.pending) throw new Error('השליחה מהוואטסאפ שלך נכשלה');
        toast.success(`הנכס נשלח אל ${contactName} מהוואטסאפ שלך`);
      } else {
        // No connected personal number: WhatsApp opens on this contact with the message ready, the broker taps send there.
        window.open(waMeLink(recipientPhone, personalText), '_blank', 'noopener,noreferrer');
      }
      await applyFollowup().catch(() => undefined);
      // Kept on the client card: when, what it looked like, and later the client's answer, so the buyer search skips it.
      if (leadId && workspace) await (supabase as any).from('lead_property_sends').insert(prepared.map(p => ({ workspace_owner_id: workspace, lead_id: leadId, ...sendRecord(asBuyerProperty(p), p.r.localId) }))).then(() => undefined, () => undefined);
      setConfirming(false);
      onDone();
    } catch (error) {
      toast.error(error instanceof Error && /[\u0590-\u05FF]/.test(error.message) ? error.message : 'השליחה נכשלה. נסו שוב');
    } finally { setSending(false); }
  }

  const tile = (active: boolean) => cn('flex min-h-14 items-center gap-2 rounded-xl border px-2.5 py-2 text-right text-sm font-semibold transition-colors disabled:opacity-50', active ? 'border-2 border-success bg-success/10 text-foreground' : 'border-border bg-card text-muted-foreground hover:bg-muted/50');

  return <div className="space-y-4 border-t border-border pt-3" dir="rtl">
    <section className="space-y-1.5">
      <h3 className="text-sm font-bold">דרך איזה וואטסאפ לשלוח</h3>
      <div role="radiogroup" aria-label="דרך איזה וואטסאפ לשלוח" className="grid grid-cols-2 gap-2">
        <button type="button" role="radio" aria-checked={channel === 'personal'} className={tile(channel === 'personal')} onClick={() => setChannel('personal')}>
          <IdentityAvatar who="self" className="h-8 w-8 shrink-0 rounded-full object-cover" />
          <span className="min-w-0"><span className="block">הוואטסאפ שלי</span><span className="block truncate text-[11px] font-normal text-muted-foreground">{accounts.isLoading ? 'בודקת חיבור…' : personalAccount?.phone ? <span dir="ltr">{formatPhoneDisplay(personalAccount.phone)}</span> : 'לא מחובר עדיין'}</span></span>
        </button>
        <button type="button" role="radio" aria-checked={channel === 'official'} className={tile(channel === 'official')} onClick={() => setChannel('official')}>
          <IdentityAvatar who="rita" className="h-8 w-8 shrink-0 rounded-full object-cover" />
          <span className="min-w-0"><span className="block">הוואטסאפ של ריטה</span><span dir="ltr" className="block truncate text-end text-[11px] font-normal text-muted-foreground">{formatPhoneDisplay(OFFICIAL_WABA_PHONE)}</span></span>
        </button>
      </div>
      {/* Not connected yet: one tap to the free trial, or to the monthly plan once the trial was used. */}
      {channel === 'personal' && !accounts.isLoading && !personalAccount && <div className="flex justify-center"><PersonalWhatsAppGate source="שליחת נכס ללקוח" /></div>}
    </section>

    <section className="space-y-1.5">
      <h3 className="text-sm font-bold">בשם מי נשלחת ההודעה</h3>
      <div role="radiogroup" aria-label="בשם מי נשלחת ההודעה" className="grid grid-cols-2 gap-2" data-identity>
        {(['self', 'rita'] as const).map(who => <button key={who} type="button" role="radio" aria-checked={effectiveIdentity === who} disabled={channel === 'official' && who === 'self'} className={tile(effectiveIdentity === who)} onClick={() => setIdentity(who)}>
          <AutomationAvatar mode={effectiveIdentity === who ? followup.mode : 'off'} who={who} size={36} />{who === 'self' ? 'בשמי' : 'בשם ריטה'}
        </button>)}
      </div>
      {channel === 'official' && <p className="text-xs text-muted-foreground">מהוואטסאפ של ריטה ההודעה יוצאת תמיד בשם ריטה, בדיוק כפי שמוצגת.</p>}
    </section>

    <section className="space-y-1.5">
      <h3 className="text-sm font-bold">תצוגה מקדימה</h3>
      {draft && (channel !== 'official' || officialFree) ? <Textarea aria-label="נוסח ההודעה" dir="rtl" rows={9} className="text-base leading-6" value={draft} onChange={e => setDraft(e.target.value)} /> : null}
      {preparing || drafting
        ? <div role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />{drafting ? 'ריטה מתאימה את הנוסח ללקוח…' : 'מכינה את ההודעה…'}</div>
        : channel === 'official' && !officialFree && officialUnavailable
          ? <p role="alert" className="text-sm text-destructive">{officialUnavailable}</p>
          : <WhatsAppChatPreview contactName={contactName} contactAvatar={contactAvatar} text={text} attachments={attachments} />}
    </section>

    <section aria-label="המשך ואופן הפעילות" className="space-y-1.5">
      <h3 className="text-sm font-bold">המשך ואופן הפעילות</h3>
      <ActivityModeCubes compact label="המשך ואופן הפעילות מול הלקוח" value={followup} onChange={setFollowup} />
      {!lead.data && phoneOk && channel !== 'personal' && <p className="text-xs text-muted-foreground">הלקוח עדיין לא בכרטיסי הלקוחות, הבחירה תחול כשהוא יענה.</p>}
    </section>

    {!phoneOk && recipientPhone.trim() && <p role="alert" className="text-sm text-destructive">יש להזין מספר נייד ישראלי תקין</p>}
    {stickySend
      ? <div className="sticky bottom-0 z-10 -mx-3 flex justify-end border-t border-border bg-card px-3 py-2"><Button type="button" variant="success" className="h-11 gap-1.5 px-5 text-base font-bold" disabled={blocked || sending} onClick={() => setConfirming(true)}><Send className="h-4 w-4" />שליחה</Button></div>
      : <Button type="button" variant="success" className="w-full gap-1.5" disabled={blocked || sending} onClick={() => setConfirming(true)}><Send className="h-4 w-4" />המשך לשליחה</Button>}

    <AlertDialog open={confirming} onOpenChange={open => !sending && setConfirming(open)}>
      <AlertDialogContent dir="rtl">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-right">שליחת {prepared.length === 1 ? 'נכס אחד' : `${prepared.length} נכסים`} אל {contactName}</AlertDialogTitle>
          <AlertDialogDescription className="text-right">
            {channel === 'official' ? 'מהוואטסאפ של ריטה' : personalAccount ? 'מהוואטסאפ שלך' : 'הוואטסאפ שלך ייפתח עם ההודעה מוכנה'}, {effectiveIdentity === 'rita' ? 'בשם ריטה' : 'בשמך'}. המשך הפעילות: {activityChoiceLabel(followup)}.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="flex-row-reverse gap-2 sm:justify-start">
          <AlertDialogCancel disabled={sending}>ביטול</AlertDialogCancel>
          <Button type="button" variant="success" disabled={sending} onClick={() => void send()}>{sending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'אישור ושליחה'}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>;
}
