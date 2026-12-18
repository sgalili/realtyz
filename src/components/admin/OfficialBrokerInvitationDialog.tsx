import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Send, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { personalBrokerLink, renderBrokerInvitation } from '@/lib/brokerInvitation';
import { BROKER_STAGE_LABELS, type BrokerOnboardingStatus } from '@/lib/brokerOnboarding';
import { getOfficialWaNumber, OFFICIAL_WABA_PHONE } from '@/lib/officialWa';
import { formatPhoneDisplay } from '@/lib/formatPhone';
import { useCampaignPricing } from '@/hooks/useCampaignPricing';
import { agorotToCredits } from '@/lib/credits';
import { publicUrl } from '@/lib/publicUrl';
const FIRST_CONTACT_PREVIEW = 'היי {{1}},\n\nראיתי את המודעה שלך ב{{2}} ורציתי לשאול בקצרה: האם יעניין אותך לקבל גישה בחינם למערכת AI מתקדמת למתווכים, שמרכזת נכסים, לידים וקמפיינים במקום אחד?\n\nאם כן, פשוט השב ״כן״ ונמשיך מכאן.\nאם לא מתאים, אפשר להשיב ״הסרה״ ולא נפנה שוב.\n\nריטה | TORAFF';
import { brokerWhatsAppRequest, BrokerInvitationSkipped, BrokerInvitationUnresolved } from '@/lib/brokerWhatsAppRequest';
import { InvitationAttachmentPicker } from './InvitationAttachmentPicker';
import { useServerFn } from '@tanstack/react-start';
import { restartBrokerInvitation } from '@/lib/brokerInvitationRestart.functions';

async function invoke(body: Record<string, unknown>) {
  return brokerWhatsAppRequest('admin-broker-invitation', body);
}

function useBrokerWhatsAppEligibility(brokerId: string, enabled = true) {
  return useQuery({
    queryKey: ['broker-whatsapp-invitation-eligibility', brokerId],
    enabled,
    retry: false,
    staleTime: 0,
    queryFn: async () => {
      const data = await invoke({ action: 'whatsapp_eligibility', broker_id: brokerId });
      return { hasSavedWhatsApp: data?.eligible === true, canSend: data?.can_send === true, reason: String(data?.reason ?? ''), phone: typeof data?.recipient_phone === 'string' ? data.recipient_phone : null };
    },
  });
}

/** WhatsApp invitation content, usable inside any dialog or tab. */
export function OfficialBrokerInvitationPanel({ broker, onClose, onSent, attachmentId, useDiscoveredWhatsApp = false, outreach = false }: { broker: { id: string; full_name?: string | null; recipient_name?: string | null }; onClose: () => void; onSent?: () => void; attachmentId?: string | null; useDiscoveredWhatsApp?: boolean; outreach?: boolean }) {
  const open = true;
  // No file is selected unless the user explicitly chooses or uploads one.
  const [ownAttachment, setOwnAttachment] = useState<string | null>(null);
  const effectiveAttachment = attachmentId !== undefined ? attachmentId : ownAttachment;
  // The fixed first message is itself the opt-in request; pressing send is the Super Admin's explicit confirmation.
  const consent = true;
  const demo = false;
  const [feedback, setFeedback] = useState('');
  const [unresolved, setUnresolved] = useState(false);
  const requestId = useRef(crypto.randomUUID());
  // Only an explicit refresh asks the server for a live Meta re-check; the known approved template opens ready.
  const forceRefresh = useRef(false);
  const qc = useQueryClient();
  const validation = '';
  const whatsappEligibility = useBrokerWhatsAppEligibility(broker.id);
  const hasSavedWhatsApp = whatsappEligibility.data?.hasSavedWhatsApp === true;
  // Fixed wording only; the server picks the variant from the recipient's saved gender.
  const state = useQuery({ queryKey: ['official-broker-template', broker.id, outreach], enabled: open, retry: 1, retryDelay: 1500, staleTime: 0, refetchInterval: query => ['PENDING', 'NOT_REGISTERED'].includes(String((query.state.data as { status?: string } | undefined)?.status)) ? 20000 : false, refetchOnWindowFocus: true,
    // A hung status call must end in a retryable error, never an endless "checking" state.
    queryFn: () => { const refresh = forceRefresh.current; forceRefresh.current = false; return Promise.race([invoke({ action: 'status', broker_id: broker.id, ...(outreach?{outreach:true}:{}), ...(refresh?{refresh:true}:{}) }), new Promise<never>((_, reject) => setTimeout(() => reject(new Error('בדיקת אישור Meta לא הסתיימה בזמן. לחצו על רענון.')), 25000))]); } });
  const canSend = whatsappEligibility.data?.canSend === true && state.data?.can_send === true;
  // Only the fixed short opt-in template is ever previewed; no legacy long text fallback.
  const text: string = String(state.data?.text ?? FIRST_CONTACT_PREVIEW).replace('{{1}}', '{brokerName}').replace('{{2}}', 'יד2');
  const demoLink: string = state.data?.demo_link ?? publicUrl('/demo');
  const previewLink = demo ? demoLink : personalBrokerLink(broker.id);
  const pricing = useCampaignPricing(open);
  const waPrice = pricing.data?.find(p => p.action_key === 'whatsapp_marketing');
  const onboarding = useQuery({ queryKey: ['broker-onboarding', broker.id], enabled: open, queryFn: async () => {
    const { data, error } = await supabase.rpc('broker_onboarding_status', { _broker: broker.id });
    if (error) throw error;
    return data as BrokerOnboardingStatus | null;
  } });
  // The official number is a fixed platform constant; show it immediately instead of a blank label while the lookup runs.
  const sender = useQuery({ queryKey: ['official-wa-number'], enabled: open, queryFn: getOfficialWaNumber, placeholderData: OFFICIAL_WABA_PHONE });
  const mutation = useMutation({ mutationFn: (action: 'send') => invoke({ action, broker_id: broker.id, ...(outreach?{outreach:true}:{}), ...(action === 'send' ? { request_id: requestId.current, consent, demo, attachment_id: effectiveAttachment ?? null, use_discovered_whatsapp: useDiscoveredWhatsApp } : {}) }), onSuccess: async (d: { attachment_status?: string } | null) => {
    setFeedback(`Meta קיבלה את ההזמנה. מסירה לנמען טרם אומתה.${d?.attachment_status === 'failed' ? ' הקובץ המצורף לא נשלח: Meta מאפשרת קובץ רק בשיחה פתוחה מ-24 השעות האחרונות.' : d?.attachment_status === 'sent' ? ' הקובץ המצורף נשלח.' : ''}`); onSent?.(); void qc.invalidateQueries({ queryKey: ['broker-onboarding'] });
    void qc.invalidateQueries({ queryKey: ['broker-contact-history'] });
    void qc.invalidateQueries({ queryKey: ['broker-outreach'] });
    void qc.invalidateQueries({ queryKey: ['broker-sent-brokers'] });
    void qc.invalidateQueries({ queryKey: ['broker-whatsapp-invitation-eligibility', broker.id] });
    void qc.invalidateQueries({ queryKey: ['broker-contact-queue'] });
    void qc.invalidateQueries({ queryKey: ['broker-onboarding', broker.id] });
  }, onError: e => { setFeedback(e.message); if (e instanceof BrokerInvitationUnresolved) setUnresolved(true); if (e instanceof BrokerInvitationSkipped) {
    void qc.invalidateQueries({ queryKey: ['broker-whatsapp-invitation-eligibility', broker.id] });
    void qc.invalidateQueries({ queryKey: ['broker-contact-queue'] });
    void state.refetch();
  } } });
  const registration = useMutation({ mutationFn: () => invoke({ action: 'register', broker_id: broker.id, ...(outreach?{outreach:true}:{}) }), onSuccess: () => { void state.refetch(); }, onError: (error: Error) => setFeedback(error.message) });
  const status = state.data?.status;
  const labels: Record<string, string> = { NOT_REGISTERED: 'הנוסח טרם הוגש ל-Meta', PENDING: 'ממתין לאישור Meta', APPROVED: 'תבנית מאושרת', REJECTED: 'Meta דחתה את התבנית', PAUSED: 'התבנית מושהית', DISABLED: 'התבנית אינה פעילה' };
  return <div className="space-y-3">
      <p className="text-sm text-muted-foreground">נשלח בתבנית Meta מאושרת מהמספר הרשמי <span dir="ltr">{formatPhoneDisplay(sender.data ?? OFFICIAL_WABA_PHONE)}</span>.</p>
      {onboarding.data && <p role="status" className="text-sm text-primary">{BROKER_STAGE_LABELS[onboarding.data.stage]}{onboarding.data.pending_properties > 0 ? ` · ${onboarding.data.pending_properties} נכסים לבדיקה` : ''}</p>}
      {onboarding.isError && <p role="alert" className="text-destructive">לא ניתן לקרוא את שלב ההצטרפות</p>}
      <Label>תצוגת ההודעה לנמען</Label>
      <p className="whitespace-pre-wrap break-words border-s-2 border-border ps-3 text-sm leading-6">{renderBrokerInvitation(text, { brokerName: (broker.recipient_name || broker.full_name || '').trim().split(/\s+/)[0] || 'מתווך', authLink: previewLink }).split(previewLink).map((part, index, parts) => <span key={index}>{part}{index < parts.length - 1 && <a href={previewLink} target="_blank" rel="noopener noreferrer" className="break-all text-primary underline">{previewLink}</a>}</span>)}</p>
      <div className="flex justify-between items-center gap-2"><span role="status" className="text-sm text-muted-foreground">{state.isPending || (state.isFetching && !status) ? 'בודק אישור Meta…' : state.isError && !status ? 'בדיקת Meta נכשלה' : <span className={status === 'APPROVED' ? 'font-medium text-success' : status === 'REJECTED' || status === 'DISABLED' ? 'font-medium text-destructive' : 'text-muted-foreground'}>{labels[status] || status}{state.isFetching ? ' · מרענן…' : ''}</span>}</span><Button size="icon" variant="ghost" aria-label="רענון אישור Meta" disabled={!!validation || mutation.isPending} onClick={() => { forceRefresh.current = true; void state.refetch({ cancelRefetch: true }); }}><RefreshCw className={`h-4 w-4 ${state.isFetching ? 'animate-spin' : ''}`} /></Button></div>
      <p role="note" className="text-sm font-medium">עלות שליחה לנמען חדש ללא היסטוריה: {waPrice ? `${agorotToCredits(waPrice.price_agorot).toLocaleString('he-IL')} קרדיטים להודעה` : pricing.isLoading ? 'טוען…' : 'לא הוגדרה'}</p>
      {state.error && !state.isFetching && <p role="alert" className="break-words text-sm text-destructive">{state.error.message}</p>}
      {whatsappEligibility.isSuccess && !hasSavedWhatsApp && <p role="alert" className="text-sm text-destructive">{whatsappEligibility.data.reason || 'חסר מספר נייד תקין להזמנה. יש לשמור מספר וואטסאפ אישי או מספר נייד בפרופיל המתווך.'}</p>}
      {whatsappEligibility.isError && <p role="alert" className="text-sm text-destructive">לא ניתן לבדוק את מספר ההזמנה כרגע. נסו לרענן; הפרטים השמורים לא שונו.</p>}
      {hasSavedWhatsApp && !canSend && <p role="status" className="text-sm text-muted-foreground">{state.data?.reason || whatsappEligibility.data?.reason || 'בודק זכאות להזמנה ראשונה…'}</p>}
      {attachmentId === undefined && <InvitationAttachmentPicker compact value={ownAttachment} onChange={setOwnAttachment} recipientRole="broker" />}
      {feedback && <p role="status" className="break-words text-sm">{feedback}</p>}
      <div className="flex flex-row justify-between gap-2"><Button variant="outline" disabled={mutation.isPending || registration.isPending} onClick={onClose}>ביטול</Button>{status === 'APPROVED' ? <Button disabled={!consent || !hasSavedWhatsApp || !canSend || whatsappEligibility.isFetching || !!validation || mutation.isPending || mutation.isSuccess || unresolved || feedback.startsWith('לא ניתן לאשר')} onClick={() => { setFeedback(''); mutation.mutate('send'); }}><Send className="h-4 w-4" />{mutation.isPending ? 'שולח…' : 'שליחת הזמנה'}</Button> : status === 'NOT_REGISTERED' ? <Button disabled={registration.isPending || state.isFetching} onClick={() => registration.mutate()}>הגשת הנוסח לאישור Meta</Button> : <span role="status" className="text-sm text-muted-foreground">{status === 'PENDING' ? 'השליחה חסומה עד אישור Meta · המתווך נשאר בממתינים והסטטוס מתעדכן אוטומטית' : 'השליחה תתאפשר לאחר אישור התבנית'}</span>}</div>
    </div>;
}

export function OfficialBrokerInvitationDialog({ broker, triggerLabel, triggerClassName, restartOnOpen = false }: { broker: { id: string; full_name?: string | null }; triggerLabel?: string; triggerClassName?: string; restartOnOpen?: boolean }) {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [unresolved, setUnresolved] = useState(false);
  const restartRequestId = useRef(crypto.randomUUID());
  const sendRequestId = useRef(crypto.randomUUID());
  const inFlight = useRef(false);
  const restart = useServerFn(restartBrokerInvitation);
  const qc = useQueryClient();
  const whatsappEligibility = useBrokerWhatsAppEligibility(broker.id, !restartOnOpen || open);
  const hasSavedWhatsApp = whatsappEligibility.data?.hasSavedWhatsApp === true;

  const restartAndSend = async () => {
    if (inFlight.current || unresolved) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      // The protected restart rotates the invitation token without touching Auth, inventory, verified fields or chat history.
      await restart({ data: { brokerId: broker.id, requestId: restartRequestId.current, confirmed: true } });
      // A separate idempotency key protects the provider send from the restart RPC and from duplicate clicks.
      const result = await invoke({ action: 'send', broker_id: broker.id, request_id: sendRequestId.current, consent: true, demo: false, attachment_id: null, use_discovered_whatsapp: true }) as { success?: boolean; status?: string; message_id?: string } | null;
      if (!result?.success || !result.message_id) throw new Error('Meta לא אישרה את שליחת ההזמנה. בדקו את היסטוריית השליחה לפני ניסיון נוסף.');
      setSent(true);
      setOpen(false);
      toast.success('Meta קיבלה את ההזמנה לשליחה בWhatsApp. מסירה לנמען טרם אומתה.');
      // Cache refreshes are background work: a slow status read must never hold the action in its loading state.
      for (const key of ['broker-onboarding', 'broker-whatsapp-invitation-eligibility', 'official-broker-template', 'broker-contact-queue', 'broker-contact-history', 'broker-sent-brokers', 'broker-outreach', 'broker-invite-queue']) {
        void qc.invalidateQueries({ queryKey: [key] });
      }
    } catch (cause) {
      if (cause instanceof BrokerInvitationUnresolved) setUnresolved(true);
      const message = cause instanceof Error && cause.message ? cause.message : 'איפוס ההזמנה או שליחתה נכשלו. נסו שוב.';
      setError(message);
      toast.error(message);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  // Neither a saved personal WhatsApp nor a valid profile phone: hide the regular invitation trigger.
  if (!restartOnOpen && !hasSavedWhatsApp && !open) return null;
  return <>
    <Button variant={triggerLabel ? 'default' : 'ghost'} size={triggerLabel ? 'default' : 'icon'} className={triggerLabel ? 'h-11 text-base' : triggerClassName ?? 'h-8 w-8'} aria-label={restartOnOpen ? 'איפוס ושליחה חוזרת של הזמנה' : 'שליחת הזמנה רשמית בWhatsApp'} title={restartOnOpen ? 'איפוס ושליחה חוזרת של הזמנה' : whatsappEligibility.data?.reason || 'שליחת הזמנה רשמית בWhatsApp'} disabled={restartOnOpen ? busy : (!hasSavedWhatsApp || !whatsappEligibility.data?.canSend || whatsappEligibility.isFetching)} onClick={() => { setOpen(true); setSent(false); setError(''); restartRequestId.current = crypto.randomUUID(); sendRequestId.current = crypto.randomUUID(); }}><Send className="h-4 w-4 shrink-0" />{triggerLabel}</Button>
    <Dialog open={open} onOpenChange={value => { if (busy && !value) return; setOpen(value); if (!value && sent) void qc.invalidateQueries({ queryKey: ['broker-contact-queue'] }); }}><DialogContent dir="rtl" className={`w-[calc(100%-2rem)] max-w-xl max-h-[calc(100dvh-2rem)] overflow-y-auto text-right${restartOnOpen ? ' max-w-md [&>div:first-child]:-me-4 [&>div:first-child]:-mt-4' : ''}`}>
      <DialogHeader><DialogTitle className={restartOnOpen ? 'pe-10' : undefined}>{restartOnOpen ? `הזמנה ל${broker.full_name || 'מתווך'}` : <>הזמנה בWhatsApp ל{broker.full_name || 'מתווך'}</>}</DialogTitle><DialogDescription className="sr-only">שליחת הזמנה בוואטסאפ בתבנית Meta מאושרת</DialogDescription></DialogHeader>
      {open && (restartOnOpen ? <div className="space-y-4">
        {whatsappEligibility.data?.phone && <p className="text-sm text-muted-foreground">בוואטסאפ למספר <span dir="ltr" className="font-medium text-foreground">{formatPhoneDisplay(whatsappEligibility.data.phone)}</span></p>}
        {/* The exact first message the recipient gets: the approved consent template. */}
        <div className="rounded-2xl bg-whatsapp-chat p-3"><p aria-label="ההודעה שתישלח" className="ms-auto max-w-[92%] whitespace-pre-wrap break-words rounded-xl rounded-se-none bg-whatsapp-bubble-out px-3 py-2 text-sm leading-6 text-foreground shadow-sm">{FIRST_CONTACT_PREVIEW.replace('{{1}}', (broker.full_name || '').trim().split(/\s+/)[0] || 'מתווך').replace('{{2}}', 'יד2')}</p></div>
        <p className="text-xs text-muted-foreground">אחרי ״כן״ ממשיכים להודעה המוקלטת ולשיחת ההיכרות.</p>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button disabled={busy || unresolved} onClick={() => void restartAndSend()} className="h-11 w-full bg-[hsl(var(--lead-whatsapp))] text-base text-white hover:bg-[hsl(var(--lead-whatsapp))]/90"><Send className={`h-4 w-4 ${busy ? 'animate-pulse' : ''}`} />{busy ? 'שולח…' : 'שליחת ההזמנה'}</Button>
      </div> : <OfficialBrokerInvitationPanel broker={broker} useDiscoveredWhatsApp onClose={() => setOpen(false)} onSent={() => setSent(true)} />)}
    </DialogContent></Dialog>
  </>;
}
