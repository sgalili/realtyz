import { fetchInviteDelivery } from '@/lib/inviteDelivery';
import { FixNumber } from './BrokerWaAudit';
import { outreachEventLabel } from '@/lib/outreachEventLabels';
import { useAdminSelection, useSelectableCard } from '@/components/admin/users/adminSelection';
import { SelectBox } from '@/components/ui/multi-select-controls';
import { importRatioLabel } from '@/lib/importRatio';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Save, Loader2, Mail, UserRoundSearch, Check, X, Trash2, ShieldCheck, ChevronDown, Phone, Home } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { BrokerRegistryNameButton } from './BrokerRegistryNameButton';
import { MarketingContactLine, type MarketingContact } from './MarketingContactLine';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { InvitationAttachmentPicker } from './InvitationAttachmentPicker';
import { BrokerImportGate } from './BrokerImportGate';
import { inviteLockReason } from '@/lib/brokerInviteGate';
import { recipientGroup, type RecipientGroup } from '@/lib/invitationSummaries';
import { InlineEmailConsent } from './BrokerEmailInvitations';
import { formatPhoneDisplay } from '@/lib/formatPhone';
import { toast } from 'sonner';
import { useNavigate } from '@/lib/router-compat';
import { useSuperAdminGate as useAdminGate } from '@/hooks/useSuperAdminGate';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useWorkspace } from '@/hooks/useWorkspace';
import { returnState } from '@/lib/returnNav';
import { invitationHistoryKey, threadInvitationHistory } from '@/lib/invitationHistory';
import { readSuperAdminViewState, saveSuperAdminViewState } from '@/lib/superAdminViewState';
import { DeveloperLogo } from '@/components/developers/DeveloperLogo';
import { BrokerWhatsAppContact } from './BrokerWhatsAppContact';
import { BrokerWaReplyName } from './BrokerWaReplyName';
import { BrokerNumberEditor } from './BrokerNumberEditor';
import { AdminAccountNotes, AdminAccountNotePreview } from './AdminAccountNotes';
import { useAdminAccountNotes } from '@/hooks/useAdminAccountNotes';
import { isActiveNote } from '@/lib/accountNoteState';
import { RitaProfileCall } from '@/components/dealroom/RitaCallSummary';
import { sortDiscoveryPriority, nextDiscoverySort, type DiscoverySortMode } from '@/lib/brokerDiscoveryPriority';
import { BrokerScannerPanel, scannerCall } from './BrokerScannerPanel';
import { emptyImportSearch, matchesImportSearch, newestImportsFirst, type ImportSearch } from '@/lib/adminImportPresentation';
import { useAdminImportJobs } from '@/hooks/useAdminImportJobs';
import { activeImportHistoryIds } from '@/lib/importHistoryActivity';
import { firstContactBody } from '../../../supabase/functions/_shared/brokerInvitationTemplate';
import { brokerWhatsAppRequest } from '@/lib/brokerWhatsAppRequest';
import { brokerUserError } from '../../../supabase/functions/_shared/brokerRecovery';
import { deliveryKey, deliveryOptions, isDeliveryFilter, isReplySignalFilter, matchesReplySignal, replySignalOptions, type ReplySignal, type ReplySignalFilter, isReplyModeFilter, matchesPendingBroker, pendingBrokerCounts, pendingBrokerOptions, replyModeKey, replyModeOptions, type DeliveryFilter, type PendingBrokerFilter, type ReplyModeFilter } from '@/lib/pendingBrokerFilters';
import { usePlatformSettings } from '@/hooks/usePlatformSettings';
import { resolveRitaMode, workspaceRitaMode } from '@/lib/ritaMode';
import { ritaIdentityFor } from '@/lib/ritaIdentity';

export type ContactBroker = { created_at?: string; user_id: string; full_name: string; phone: string | null; whatsapp_phone?: string | null; whatsapp_link?: string | null; email: string | null; license_number: string | null; office_name: string | null; office_logo_url?: string | null; avatar_url?: string | null; is_developer?: boolean; profile_license?: string | null; city?: string | null; license_verified?: boolean; registry_no_match?: boolean; gender?: string | null; drafts: number; yad2_total?: number | null; importing?: boolean; yad2_total_projects?: number | null; projects?: number; apartments?: number; contact_status: 'pending_contact' | 'complete'; first_login_at: string | null; first_invitation_at?: string | null; email_consent_at: string | null; email_invited_at: string | null };

async function invoke<T>(fn: string, body: Record<string, unknown>): Promise<T> {
  return brokerWhatsAppRequest<T>(fn, body);
}

function ContactReadError({ error, retry }: { error: unknown; retry: () => void }) {
  return <div className="space-y-2"><p role="alert" className="text-base text-destructive">{brokerUserError(error)}</p><Button variant="outline" onClick={retry}>ניסיון נוסף</Button></div>;
}

const DEFAULT_SUBJECT = (first: string) => first ? `היי ${first}, פרטים על המערכת לניהול נכסים ולידים` : 'פרטים על המערכת לניהול נכסים ולידים';
const DEFAULT_EMAIL = (name: string) => firstContactBody('email').replace('{brokerName}', name);

function EmailSendDialog({ b, contactPhone, contactName, sendLocked }: { b: ContactBroker; contactPhone?: string | null; contactName?: string | null; sendLocked?: string }) {
  // Greeting and title use the actual recipient: the saved contact person when set, otherwise the account holder.
  const recipientName = (contactName?.trim() || b.full_name || '').trim();
  const recipientFirst = recipientName.split(/\s+/)[0] || '';
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState(b.email ?? '');
  const [body, setBody] = useState(() => DEFAULT_EMAIL(recipientFirst));
  const bodyTouched = useRef(false);
  const [subject, setSubject] = useState(() => DEFAULT_SUBJECT(recipientFirst));
  const [attachmentId, setAttachmentId] = useState<string | null>(null);
  const [consentAt, setConsentAt] = useState<string | null>(b.email_consent_at);
  useEffect(() => { setConsentAt(b.email_consent_at); }, [b.email_consent_at]);
  // Draft survives a mobile file-picker page reload in this tab: reopen with the same text and file.
  const draftKey = `toraff-email-invite-draft:${b.user_id}`;
  useEffect(() => {
    try { const d = JSON.parse(sessionStorage.getItem(draftKey) ?? 'null') as { body?: string; subject?: string; email?: string; attachmentId?: string | null } | null;
      if (!d) return; bodyTouched.current = true; if (d.body) setBody(d.body); if (d.subject) setSubject(d.subject); if (d.email) setEmail(d.email); setAttachmentId(d.attachmentId ?? null); setOpen(true);
    } catch { sessionStorage.removeItem(draftKey); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { if (open) sessionStorage.setItem(draftKey, JSON.stringify({ body, subject, email, attachmentId })); else sessionStorage.removeItem(draftKey); }, [open, body, subject, email, attachmentId, draftKey]);
  // Same gender-matched default wording as the WhatsApp template, filled with the recipient's first name.
  const sharedText = useQuery({ queryKey: ['broker-template-texts', 'recipient', b.user_id], enabled: open, queryFn: () => invoke<{ email_recipient?: string; demo_link?: string }>('admin-broker-invitation', { action: 'texts', broker_id: b.user_id }) });
  useEffect(() => {
    const t = sharedText.data?.email_recipient;
    if (!t || bodyTouched.current) return;
    setBody(t.replace(/\{brokerName\}|\[שם פרטי\]/g, recipientFirst).trim());
  }, [sharedText.data, recipientFirst]);
  const saveEmail = useMutation({
    mutationFn: () => invoke('admin-broker-contact', { action: 'save', user_id: b.user_id, email: email.trim() }),
    onSuccess: () => { toast.success('האימייל נשמר'); void qc.invalidateQueries({ queryKey: ['broker-contact-queue'] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const send = useMutation({
    mutationFn: () => invoke<{ sent: number; results?: { status: string; error?: string }[] }>('admin-broker-email-invitation', { action: 'send_batch', broker_id: b.user_id, limit: 1, message: body.trim(), first_contact: true, subject: subject.trim() || DEFAULT_SUBJECT, attachment_id: attachmentId }),
    onSuccess: d => { if (d.sent) { toast.success('המייל התקבל לשליחה · מסירה לנמען טרם אומתה'); setOpen(false); } else { const r = d.results?.[0]; toast.error(r?.status === 'skipped' ? 'המייל לא נשלח: כבר נשלחה הזמנה או שהחשבון כבר נכנס' : `המייל לא נשלח${r?.error ? `: ${brokerUserError(r.error)}` : ''}`); } for (const key of ['broker-contact-queue', 'broker-contact-history', 'broker-sent-brokers', 'broker-email-states', 'broker-email-summary', 'rita-live-sessions', 'broker-outreach']) void qc.invalidateQueries({ queryKey: [key] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  // Global save: the edited wording (first name restored to its placeholder) becomes the default for future email invites only.
  const saveGlobal = useMutation({
    mutationFn: () => { const first = recipientFirst.trim(); const text = first ? body.trim().replace(new RegExp(`^(היי\\s+)${first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), '$1{brokerName}') : body.trim(); return invoke('admin-broker-invitation', { action: 'save_email_text', text }); },
    onSuccess: () => { toast.success('הנוסח נשמר כברירת המחדל למיילים'); void qc.invalidateQueries({ queryKey: ['broker-template-texts'] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const emailDirty = email.trim().toLowerCase() !== (b.email ?? '');
  // The button stays clickable; missing details are explained instead of silently disabling it.
  const trySend = async () => {
    if (!email.trim()) { toast.error('יש להזין כתובת אימייל'); return; }
    if (emailDirty) { try { await saveEmail.mutateAsync(); } catch { return; } }
    if (body.trim().length < 10) { toast.error('נוסח המייל קצר מדי'); return; }
    send.mutate();
  };
  return <>
    <Button variant="ghost" className={`h-7 gap-1 px-0.5 font-normal sm:h-8 ${b.email ? 'min-w-0 max-w-24 sm:max-w-40' : 'min-w-[78px]'}`} aria-label={`שליחת הודעה במייל ל${b.full_name || 'מתווך'}`} title={b.email || 'הוסף מייל'} onClick={() => { if (sendLocked) { toast.info(sendLocked); return; } setOpen(true); }}><span dir={b.email ? 'ltr' : 'rtl'} className={`min-w-0 text-xs ${b.email ? 'truncate' : 'whitespace-nowrap'}`}>{b.email || 'הוסף מייל'}</span><Mail className="h-4 w-4 shrink-0" /></Button>
    <Dialog inline open={open} onOpenChange={v => { if (!send.isPending) setOpen(v); }}>
      <DialogContent dir="rtl" className="w-[calc(100%-2rem)] max-w-xl max-h-[calc(100dvh-2rem)] overflow-y-auto text-right">
        <DialogHeader><DialogTitle>הזמנה במייל ל{recipientName || 'מתווך'}</DialogTitle><DialogDescription className="sr-only">שליחת הזמנה במייל בלבד</DialogDescription></DialogHeader>
        <div className="space-y-3">
        <div className="flex gap-2">
          <Input aria-label="כתובת אימייל" className="h-11 text-base" dir="ltr" type="email" placeholder="name@example.com" value={email} onChange={e => setEmail(e.target.value)} />
          <Button variant="outline" className="h-11" disabled={!email.trim() || !emailDirty || saveEmail.isPending} onClick={() => saveEmail.mutate()}>{saveEmail.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}שמירה</Button>
        </div>
        <InlineEmailConsent brokerId={b.user_id} consentAt={consentAt} onSaved={setConsentAt} />
        <label className="block space-y-1"><span className="text-sm font-medium">כותרת המייל</span><Input aria-label="כותרת המייל" className="h-11 text-base" maxLength={200} value={subject} onChange={e => setSubject(e.target.value)} /></label>
        <Textarea aria-label="נוסח המייל" className="min-h-[200px] text-base" value={body} onChange={e => { bodyTouched.current = true; setBody(e.target.value); }} />
        <InvitationAttachmentPicker compact autoSelectSummary value={attachmentId} onChange={setAttachmentId} recipientRole={contactPhone ? 'marketing_company' : b.is_developer ? 'developer' : 'broker'} />
        {b.email_invited_at && <p className="text-sm text-muted-foreground">כבר נשלחה פנייה במייל למתווך זה.</p>}
        <DialogFooter className="flex-row justify-between gap-2 sm:justify-between">
          <div className="flex gap-2"><Button variant="outline" disabled={send.isPending} onClick={() => setOpen(false)}>ביטול</Button><Button variant="outline" disabled={saveGlobal.isPending || body.trim().length < 20} onClick={() => saveGlobal.mutate()}>{saveGlobal.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}שמירה כללית</Button></div>
          <Button disabled={send.isPending} onClick={() => void trySend()}>{send.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}שליחה</Button>
        </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  </>;
}

function useOpenWorkspace() {
  const { setActiveWorkspace } = useWorkspace();
  const navigate = useNavigate();
  return async (id: string, developer?: boolean) => {
    const origin = returnState();
    try { await setActiveWorkspace(id); navigate(developer ? '/developer-dashboard' : '/clients/all?view=properties', developer ? { state: origin } : undefined); } catch { /* toast shown by switcher */ }
  };
}

/** Brokerage office name (bold, click-to-edit with dotted underline) with its logo when one exists. */
function OfficeNameField({ b, showLogo = true }: { b: ContactBroker; showLogo?: boolean }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(b.office_name ?? '');
  const save = useMutation({
    mutationFn: () => invoke('admin-broker-contact', { action: 'save', user_id: b.user_id, office_name: value.trim() }),
    onSuccess: () => { toast.success('שם המשרד נשמר'); setEditing(false); void qc.invalidateQueries({ queryKey: ['broker-contact-queue'] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const commit = () => { if (value.trim().length < 2) { toast.error('שם המשרד קצר מדי'); return; } save.mutate(); };
  if (editing) return <span className="flex w-full min-w-0 items-start gap-1">
    <textarea autoFocus dir="rtl" rows={2} aria-label="שם משרד התיווך" className="min-h-[2.5rem] w-full min-w-0 flex-1 resize-y rounded-md border border-input bg-background px-2 py-1 text-right text-sm leading-snug [unicode-bidi:plaintext] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-base" value={value} onChange={e => setValue(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commit(); } if (e.key === 'Escape') setEditing(false); }} />
    <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="שמירת שם המשרד" disabled={save.isPending} onClick={commit}>{save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}</Button>
    <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="ביטול" onClick={() => { setValue(b.office_name ?? ''); setEditing(false); }}><X className="h-4 w-4" /></Button>
  </span>;
  return <span className="flex min-w-0 shrink items-center gap-1.5">
    {showLogo && (b.is_developer ? <DeveloperLogo name={b.office_name} logoUrl={b.office_logo_url} className="h-7 w-7" /> : b.office_logo_url && <img src={b.office_logo_url} alt="" className="h-7 w-7 shrink-0 rounded-md object-contain" />)}
    <button type="button" disabled={!!b.first_login_at} onClick={() => setEditing(true)} aria-label="עריכת שם משרד התיווך" className={`min-w-0 truncate text-right text-sm font-bold underline decoration-dotted underline-offset-4 disabled:no-underline sm:text-base ${b.office_name ? 'text-foreground' : 'text-primary'}`}>{b.office_name || 'הוסף משרד תיווך'}</button>
  </span>;
}

function BrokerRow({ b, marketing, extra, collapse }: { b: ContactBroker; marketing?: MarketingContact | null; extra?: ReactNode; collapse?: { open: boolean; end: ReactNode; onToggle: () => void } }) {
  const pick = useSelectableCard(b.user_id);
  const selectionOn = !!useAdminSelection()?.selecting;
  const [ownOpen, setOwnOpen] = useState(false);
  const qc = useQueryClient();
  const openWs = useOpenWorkspace();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [phone, setPhone] = useState(b.phone ? formatPhoneDisplay(b.phone) : '');
  const save = useMutation({
    mutationFn: () => invoke<{ complete: boolean }>('admin-broker-contact', { action: 'save', user_id: b.user_id, phone: phone.trim() || undefined }),
    onSuccess: d => {
      toast.success(d.complete ? 'הנייד נשמר · אפשר לשלוח הזמנה' : 'נשמר · עדיין נדרש נייד'); setEditing(false); void qc.invalidateQueries({ queryKey: ['broker-contact-queue'] });
      // Pull the WhatsApp profile photo for the new number right away (never overwrites an existing photo).
      void supabase.functions.invoke('sync-owner-wa-avatar', { body: { owner_id: b.user_id } }).then(({ data }) => { if (data?.updated) { toast.success('תמונת הפרופיל יובאה מ-WhatsApp'); void qc.invalidateQueries({ queryKey: ['broker-contact-queue'] }); } }).catch(() => {});
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: async () => {
      const data = await invoke<{ results?: { user_id: string; status: string }[] }>('super-admin-delete-users', { user_ids: [b.user_id] });
      if (data.results?.find(result => result.user_id === b.user_id)?.status !== 'deleted') throw new Error('המחיקה לא הושלמה. רעננו ונסו שוב.');
    },
    onSuccess: () => {
      setDeleting(false);
      toast.success('החשבון נמחק לצמיתות');
      void Promise.all(['broker-contact-queue', 'broker-contact-history', 'broker-import-history', 'import-invitation-followups', 'workspaces'].map(queryKey => qc.invalidateQueries({ queryKey: [queryKey] })));
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const dirty = !!phone.trim() && phone.replace(/\D/g, '') !== (b.phone ? formatPhoneDisplay(b.phone).replace(/\D/g, '') : '');
  const dest = b.is_developer ? 'הפרויקטים' : 'הנכסים';
  const regLicense = b.profile_license?.trim() || b.license_number?.trim();
  const hasSelectedGender = b.gender === 'male' || b.gender === 'female';
  const setGender = useMutation({
    mutationFn: async (gender: 'male' | 'female') => {
      const { error } = await supabase.rpc('save_pending_broker_gender', { _broker: b.user_id, _gender: gender });
      if (error) throw new Error('שמירת המגדר והזיכרון נכשלה');
    },
    onSuccess: () => { toast.success('המגדר נשמר ונלמד'); void qc.invalidateQueries({ queryKey: ['broker-contact-queue'] }); void qc.invalidateQueries({ queryKey: ['broker-gender-remaining'] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const details = `${importRatioLabel(b.projects, b.yad2_total_projects)} פרויקטים • ${b.apartments ?? 0} דירות במאגר`;
  const [statusSlot, setStatusSlot] = useState<HTMLDivElement | null>(null);
  const [inviteOverride, setInviteOverride] = useState(false);
  const inviteLocked = inviteLockReason(b, inviteOverride);
  const phoneControls = !b.is_developer ? <span className="inline-flex min-w-0 items-center"><BrokerNumberEditor brokerId={b.user_id} name={b.full_name} phone={b.phone} kind="phone" />{b.phone && <a href={`tel:+${b.phone}`} className="inline-flex h-7 w-7 shrink-0 items-center justify-center text-primary" aria-label={`חיוג אל ${b.full_name} ${formatPhoneDisplay(b.phone)}`}><Phone className="h-4 w-4" /></a>}</span> : editing ? <>
          <Input autoFocus aria-label={`נייד (WhatsApp) של ${b.full_name}`} className="h-8 w-24 px-2 text-sm sm:w-36 sm:text-base" dir="ltr" inputMode="tel" placeholder="05X-XXXXXXX" value={phone} onChange={e => setPhone(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && dirty) save.mutate(); if (e.key === 'Escape') setEditing(false); }} />
          <Button size="icon" variant="ghost" className="h-7 w-7 sm:h-8 sm:w-8" aria-label="שמירת נייד" disabled={!dirty || save.isPending} onClick={() => save.mutate()}>{save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}</Button>
          <Button size="icon" variant="ghost" className="h-7 w-7 sm:h-8 sm:w-8" aria-label="ביטול" onClick={() => { setPhone(b.phone ? formatPhoneDisplay(b.phone) : ''); setEditing(false); }}><X className="h-4 w-4" /></Button>
        </> : <>
          <button type="button" dir={b.phone ? 'ltr' : 'rtl'} disabled={!!b.first_login_at} title="נייד" aria-label={b.phone ? `עריכת הנייד של ${b.full_name}` : `הוספת נייד ל${b.full_name}`} onClick={() => setEditing(true)} className={`whitespace-nowrap px-1 text-xs underline decoration-dotted underline-offset-4 disabled:no-underline sm:text-base ${b.phone ? '' : 'text-primary'}`}>{b.phone ? formatPhoneDisplay(b.phone) : 'הוסף טלפון'}</button>
          {b.phone && <a href={`tel:+${b.phone}`} className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-primary hover:bg-accent" aria-label={`חיוג אל ${b.full_name} ${formatPhoneDisplay(b.phone)}`} title={formatPhoneDisplay(b.phone)}><Phone className="h-4 w-4" /></a>}
        </>;
  // Same card language as the Users page: colored start edge, face with the open/close arrow under it, name and counters, a status chip line, details sliding open below.
  const open = collapse ? collapse.open : ownOpen;
  const toggle = collapse ? collapse.onToggle : () => setOwnOpen(o => !o);
  const hasNumber = !!(b.phone || b.whatsapp_phone);
  const chip = collapse ? null : b.importing ? { label: 'בייבוא', cls: 'bg-primary/10 text-primary', edge: 'border-s-primary' }
    : !b.is_developer && !hasNumber ? { label: 'חסר נייד', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-400', edge: 'border-s-amber-500' }
    : inviteLocked ? { label: 'ממתין לנכסים', cls: 'bg-muted text-muted-foreground', edge: 'border-s-muted-foreground' }
    : { label: 'מוכן להזמנה', cls: 'bg-success/15 text-success', edge: 'border-s-success' };
  const edge = chip?.edge ?? (b.first_login_at ? 'border-s-success' : 'border-s-primary');
  const onHeader = (e: { target: EventTarget }) => { if (selectionOn || (e.target as HTMLElement).closest('button,a,input,textarea,[role="radio"],[role="link"],[role="checkbox"],[role="dialog"]')) return; toggle(); };
  const face = b.is_developer ? <DeveloperLogo name={b.full_name} logoUrl={b.office_logo_url} className="h-9 w-9" />
    : b.avatar_url ? <img src={b.avatar_url} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" />
    : <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold text-muted-foreground">{(b.full_name || '?').trim().charAt(0)}</span>;
  return <li data-broker-card={b.is_developer ? undefined : b.user_id} {...pick.props} aria-selected={selectionOn ? pick.selected : undefined} className={`rounded-2xl border border-s-4 bg-card shadow-sm ${edge} ${selectionOn ? 'select-none' : ''} ${pick.selected ? 'bg-primary/5 ring-2 ring-primary' : ''}`}>
    <div data-broker-row="identity" className="flex cursor-pointer items-start gap-2 px-2.5 pt-2.5" onClick={onHeader}>
      {selectionOn && <SelectBox label={`בחירת ${b.full_name || 'ללא שם'}`} checked={pick.selected} onChange={() => undefined} />}
      <span className="flex shrink-0 flex-col items-center gap-[6px]">
        <button type="button" onClick={() => void openWs(b.user_id, b.is_developer)} className="block shrink-0 rounded-full hover:opacity-90" aria-label={`מעבר אל ${dest} של ${b.full_name}`}>{face}</button>
        <button type="button" aria-expanded={open} aria-label={`${open ? 'סגירת' : 'פתיחת'} הכרטיס של ${b.full_name || 'ללא שם'}`} onClick={toggle} className="block text-muted-foreground"><ChevronDown className={`block h-4 w-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} /></button>
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          {b.license_verified ? <ShieldCheck className="h-4 w-4 shrink-0 fill-none text-success" aria-label="אומת מול המאגר הממשלתי" /> : !b.is_developer && <BrokerRegistryNameButton compact userId={b.user_id} license={regLicense??''} noMatch={b.registry_no_match ?? false} onUpdated={() => { void qc.invalidateQueries({queryKey:['broker-contact-queue']}); void qc.invalidateQueries({queryKey:['broker-gender-remaining']}); }} />}
          <button type="button" onClick={() => void openWs(b.user_id, b.is_developer)} className="min-w-0 truncate text-right text-sm font-bold hover:underline" title={`מעבר אל ${dest} של ${b.full_name}`}>{b.full_name || 'ללא שם'}</button>
          {!b.is_developer && regLicense && <span dir="ltr" title="מספר רישיון" className="shrink-0 text-xs tabular-nums text-muted-foreground">{regLicense}</span>}
          {!b.is_developer && !hasSelectedGender && <span role="radiogroup" aria-label="מגדר המתווך" className="flex shrink-0">{([['male', 'גבר', '\u2642\uFE0E'], ['female', 'אישה', '\u2640\uFE0E']] as const).map(([g, label, icon]) => <Button key={g} type="button" size="icon" variant="ghost" role="radio" aria-checked={false} aria-label={label} title={label} className={`h-7 w-7 text-base ${g === 'male' ? 'text-gender-male' : 'text-gender-female'}`} disabled={setGender.isPending} onClick={() => setGender.mutate(g)}>{icon}</Button>)}</span>}
          <span className="ms-auto flex shrink-0 items-center gap-2.5 text-xs tabular-nums text-muted-foreground">
            {!b.is_developer && <span dir="ltr" title="יובאו / סה״כ ביד2" className="flex items-center gap-0.5"><Home className="h-4 w-4" aria-hidden />{importRatioLabel(b.drafts, b.yad2_total).replace(/[()]/g, '')}{b.importing && <Loader2 className="h-3 w-3 animate-spin text-primary motion-reduce:animate-none" aria-label="הייבוא פעיל" />}</span>}
          </span>
          {/* Notes and account deletion stay at the far edge, like Rita's badge on the Users cards. */}
          <span className="flex shrink-0 items-center"><AdminAccountNotes userId={b.user_id} name={b.full_name} /><Button size="icon" variant="ghost" className="h-7 w-7 shrink-0 text-destructive" aria-label={`מחיקת החשבון של ${b.full_name || 'ללא שם'}`} title="מחיקת החשבון" disabled={remove.isPending} onClick={() => setDeleting(true)}><Trash2 className="h-4 w-4" /></Button></span>
        </div>
        <div data-broker-row="office" className="mt-1 flex min-w-0 items-center gap-1.5">
          {b.is_developer ? <span className="min-w-0 flex-1 truncate text-xs text-foreground/80" title={details}>{details}</span>
            : <span className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-foreground/80 [&_button]:text-xs"><span className="min-w-0"><OfficeNameField b={b} /></span>{b.city && <span className="shrink-0">· {b.city}</span>}</span>}
        </div>
        {/* Office and city sit under the name; the latest status with its day and time comes below them. */}
        {(chip || collapse) && <div data-broker-row="status-line" className="mt-1 flex min-w-0 items-center gap-1.5">
          {chip && <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${chip.cls}`}>{chip.label}</span>}
          {collapse && <span className="flex min-w-0 shrink items-center">{collapse.end}</span>}
        </div>}
      </div>
    </div>
    {!b.is_developer && <div className="mx-2.5 mt-2 empty:hidden"><AdminAccountNotePreview userId={b.user_id} /></div>}
    {b.is_developer && <div className="mx-2.5 mt-2"><MarketingContactLine ownerId={b.user_id} devName={b.full_name} contact={marketing} /></div>}
    <div className={`grid transition-[grid-template-rows] duration-500 ease-out ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
      <div className="min-h-0 overflow-hidden">
        {open && <div className="space-y-2 px-2.5 pb-2.5 pt-2">
          <div data-broker-row="contacts" className={b.is_developer ? 'flex max-w-full flex-wrap items-center gap-0' : 'flex min-w-0 max-w-full flex-nowrap items-start gap-x-1 gap-y-0'}>
            {phoneControls}
            {!b.is_developer && <div className="min-w-0 flex-1"><BrokerWhatsAppContact brokerId={b.user_id} name={b.full_name} phone={b.whatsapp_phone} profilePhone={b.phone} statusSlot={statusSlot} sendLocked={inviteLocked} /></div>}
            <EmailSendDialog b={b} contactPhone={marketing?.contact_phone} contactName={marketing?.contact_name} sendLocked={inviteLocked} />
          </div>
          {!b.is_developer && <BrokerWaReplyName brokerId={b.user_id} className="-mt-1" />}
          {!b.is_developer && <BrokerImportGate b={b} override={inviteOverride} onOverride={() => setInviteOverride(true)} />}
          {!b.is_developer && <div ref={setStatusSlot} data-broker-row="status" className="-mt-1 empty:hidden" />}
          <RitaProfileCall key={`rita:${b.user_id}`} userId={b.user_id} />
          {extra}
        </div>}
      </div>
    </div>
    {!open && <div className="h-2.5" />}
    <Dialog open={deleting} onOpenChange={open => { if (!remove.isPending) setDeleting(open); }}>
      <DialogContent dir="rtl" className="w-[calc(100%-2rem)] max-w-md text-right">
        <DialogHeader><DialogTitle>מחיקת החשבון של {b.full_name || 'ללא שם'}</DialogTitle></DialogHeader>
        <DialogDescription>החשבון, {b.is_developer ? 'הפרויקטים' : 'הנכסים'} והנתונים המשויכים יימחקו לצמיתות. לא ניתן לשחזר את הפעולה.</DialogDescription>
        <DialogFooter className="flex-row justify-between gap-2 sm:justify-between"><Button variant="outline" disabled={remove.isPending} onClick={() => setDeleting(false)}>ביטול</Button><Button variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate()}>{remove.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}מחיקה לצמיתות</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </li>;
}

type HistoryItem = { user_id: string; recipient_kind?: string | null; phone?: string | null; developer_logo_url?: string | null; channel: 'whatsapp' | 'email'; status: string; sent_at: string; full_name: string; avatar_url: string | null; office_name: string | null; office_logo_url: string | null; content?: { to?: string; subject?: string; body?: string; links?: { label: string; url: string }[]; demo?: boolean; error?: string | null; template?: string } };
/** Short status of one send on the card: "נשלחה הזמנה", "הזמנה נקראה", "נשלחה הודעת המשך"... */
function sendStepLabel(first: boolean, status: string) {
  const what = first ? 'הזמנה' : 'הודעת המשך';
  const done: Record<string, string> = { accepted: 'נשלחה', sent: 'נשלחה', pending: 'בשליחה', failed: 'נכשלה', delivered: 'נמסרה', read: 'נקראה' };
  const verb = done[status];
  if (!verb) return `${what} · ${status}`;
  return verb === 'נשלחה' ? `נשלחה ${what}` : `${what} ${verb}`;
}
const STATUS: Record<string, string> = { accepted: 'נשלח', sent: 'נשלח', pending: 'בשליחה', failed: 'נכשל', delivered: 'נמסר', read: 'נקרא' };

/** Recipient phone beside the name in send history: dotted edit, or "הוסף טלפון" when missing. */
function HistoryPhoneField({ userId, name, phone }: { userId: string; name: string; phone: string | null }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(phone ? formatPhoneDisplay(phone) : '');
  const save = useMutation({
    mutationFn: () => invoke('admin-broker-contact', { action: 'save', user_id: userId, phone: value.trim() }),
    onSuccess: () => { toast.success('הטלפון נשמר'); setEditing(false); void qc.invalidateQueries({ queryKey: ['broker-contact-history'] }); void qc.invalidateQueries({ queryKey: ['broker-contact-queue'] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  if (editing) return <span className="inline-flex shrink-0 items-center">
    <Input autoFocus aria-label={`טלפון של ${name}`} className="h-8 w-28 px-2 text-sm" dir="ltr" inputMode="tel" placeholder="05X-XXXXXXX" value={value} onChange={e => setValue(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && value.trim()) save.mutate(); if (e.key === 'Escape') setEditing(false); }} />
    <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="שמירת טלפון" disabled={!value.trim() || save.isPending} onClick={() => save.mutate()}>{save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}</Button>
    <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="ביטול" onClick={() => setEditing(false)}><X className="h-4 w-4" /></Button>
  </span>;
  return <span className="inline-flex shrink-0 items-center">
    <button type="button" dir={phone ? 'ltr' : 'rtl'} onClick={() => { setValue(phone ? formatPhoneDisplay(phone) : ''); setEditing(true); }} aria-label={phone ? `עריכת הטלפון של ${name}` : `הוספת טלפון ל${name}`} className={`whitespace-nowrap px-1 text-sm underline decoration-dotted underline-offset-4 ${phone ? 'text-muted-foreground' : 'text-primary'}`}>{phone ? formatPhoneDisplay(phone) : 'הוסף טלפון'}</button>
    {phone && <a href={`tel:+${phone}`} className="inline-flex h-7 w-7 items-center justify-center rounded-md text-primary hover:bg-accent" aria-label={`חיוג אל ${name}`}><Phone className="h-4 w-4" /></a>}
  </span>;
}

function SendHistoryContent({ item }: { item: HistoryItem }) {
  return item.content?.body ? <>
    {item.content.to && <p><span className="font-semibold">אל: </span><span dir="ltr">{item.content.to}</span></p>}
    <p><span className="font-semibold">כותרת: </span>{item.content.subject}</p>
    {item.content.demo && <p className="text-muted-foreground">נשלח כחשבון דמו לצפייה בלבד</p>}
    <p className="whitespace-pre-wrap break-words rounded-md border border-border/60 bg-background p-3 text-base leading-relaxed">{item.content.body}</p>
    {!!item.content.links?.length && <ul className="space-y-1">{item.content.links.map(l => <li key={l.url} className="break-all"><span className="font-semibold">{l.label}: </span><a href={l.url} target="_blank" rel="noreferrer" className="text-primary underline" dir="ltr">{l.url}</a></li>)}</ul>}
    {item.content.error && <p className="text-destructive break-words">{brokerUserError(item.content.error)}</p>}
  </> : item.content?.template ? <p>נשלחה תבנית WhatsApp מאושרת: <span dir="ltr">{item.content.template}</span></p> : <p className="text-muted-foreground">התוכן המלא לא נשמר עבור שליחה זו (נשלחה לפני הוספת התיעוד).</p>;
}

export function useSendHistoryRows(enabled = true) {
  const gate = useAdminGate();
  return useQuery({ queryKey: ['broker-contact-history', gate.uid], enabled: enabled && gate.enabled, retry: false, staleTime: 5 * 60_000, queryFn: () => invoke<{ items: HistoryItem[] }>('admin-broker-contact', { action: 'history' }) });
}

export function useSentBrokers(enabled = true) {
  const gate = useAdminGate();
  return useQuery({ queryKey: ['broker-sent-brokers', gate.uid], enabled: enabled && gate.enabled, retry: false, staleTime: 5 * 60_000, refetchInterval: 60000, queryFn: () => invoke<{ brokers: ContactBroker[] }>('admin-broker-contact', { action: 'list', scope: 'sent' }) });
}

const OUTREACH_EVENT: Record<string, string> = { initial_reply_accepted: 'הגיב להזמנה', positive_reply: 'הגיב בחיוב', voice_sent: 'הודעה קולית נשלחה', call_started: 'שיחת הדגמה התחילה', call_completed: 'שיחת הדגמה הסתיימה', opted_out: 'הסיר את עצמו' };

/** Every known status step for a sent broker, oldest first, each with its own timestamp. */
function invitationTimeline(b: ContactBroker, thread: Array<HistoryItem & { followups: HistoryItem[] }>, events: { kind: string; created_at: string }[]) {
  const steps: { label: string; at: string }[] = [];
  for (const t of thread) for (const it of [t, ...t.followups]) steps.push({ label: sendStepLabel(it === t, it.status), at: it.sent_at });
  for (const e of events) { const label = outreachEventLabel(e.kind, b.gender) ?? OUTREACH_EVENT[e.kind]; if (label) steps.push({ label, at: e.created_at }); }
  if (b.first_login_at) steps.push({ label: b.gender === 'female' ? 'התחברה לחשבון' : 'התחבר לחשבון', at: b.first_login_at });
  return steps.sort((x, y) => x.at.localeCompare(y.at));
}

function SendHistory({ search, active = true }: { search: ImportSearch; active?: boolean }) {
  const q = useSentBrokers(active);
  const history = useSendHistoryRows(active);
  const gate = useAdminGate();
  const [prioritySort, setPrioritySort] = useState<DiscoverySortMode>('off');
  const scanner = useQuery({ queryKey: ['broker-wa-scanner', gate.uid], enabled: active && gate.enabled, retry: false, staleTime: 30000, queryFn: () => scannerCall({ action: 'status' }), refetchInterval: 30000 });
  const threads = threadInvitationHistory(history.data?.items ?? []);
  const lastSent = new Map<string, string>();
  for (const t of threads) for (const it of [t, ...t.followups]) if (it.sent_at > (lastSent.get(t.user_id) ?? '')) lastSent.set(t.user_id, it.sent_at);
  const sentAt = (b: ContactBroker) => [lastSent.get(b.user_id), b.first_invitation_at, b.email_invited_at].filter(Boolean).sort().pop() ?? '';
  const all = [...(q.data?.brokers ?? [])].sort((x, y) => sentAt(y).localeCompare(sentAt(x)));
  const userIds = all.map(b => b.user_id);
  const events = useQuery({ queryKey: ['broker-outreach-events', gate.uid, userIds.join(',')], enabled: active && userIds.length > 0, refetchInterval: 30000, queryFn: async () => {
    const { data, error } = await supabase.from('broker_outreach_events').select('broker_id,kind,created_at').in('broker_id', userIds).order('created_at').limit(2000);
    if (error) throw error; return (data ?? []) as { broker_id: string; kind: string; created_at: string }[];
  } });
  const devIds = all.filter(b => b.is_developer).map(b => b.user_id);
  const marketing = useQuery({ queryKey: ['marketing-contacts', gate.uid, devIds.join(',')], enabled: active && devIds.length > 0, queryFn: async () => {
    const { data, error } = await supabase.rpc('admin_marketing_contacts', { _owners: devIds });
    if (error) throw error; return new Map((data ?? []).map(r => [r.owner_id, r as MarketingContact]));
  } });
  const [group, setGroup] = useState<RecipientGroup>(() => readSuperAdminViewState().sendGroup ?? 'broker');
  useEffect(() => saveSuperAdminViewState({ sendGroup: group }), [group]);
  const groupOf = (b: ContactBroker) => recipientGroup({ recipient_kind: b.is_developer ? 'developer' : 'broker' }, marketing.data?.get(b.user_id)?.company_name);
  const count = (g: RecipientGroup) => all.filter(b => groupOf(b) === g).length;
  const searching = search.text.trim() || search.kind !== 'all' || search.whatsapp !== 'all';
  const filtered = all.filter(b => (searching || groupOf(b) === group) && matchesImportSearch({ ...b, kind: groupOf(b) }, { ...search, channel: 'all' }));
  const shown = prioritySort !== 'off' ? sortDiscoveryPriority(filtered, scanner.data?.overview?.rows ?? [], prioritySort) : filtered;
  const [openKey, setOpenKey] = useState<string | null>(() => readSuperAdminViewState().openSendKey ?? null);
  const toggleOpen = (key: string) => { const next = openKey === key ? null : key; setOpenKey(next); saveSuperAdminViewState({ openSendKey: next }); };
  const [visibleCount, setVisibleCount] = useState(100);
  useEffect(() => setVisibleCount(100), [group, search, prioritySort]);
  const selection = useAdminSelection();
  const shownKey = shown.map(b => b.user_id).join(',');
  useEffect(() => { if (active) selection?.reportVisible(shownKey ? shownKey.split(',') : []); }, [shownKey, active]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="space-y-4">
    <div data-import-secondary-tabs className="sticky top-[66px] z-20 space-y-4 bg-background pb-4 has-[[data-scanner-open]]:static">
      <Tabs value={group} onValueChange={v => setGroup(v as RecipientGroup)} dir="rtl"><TabsList secondary className="grid w-full grid-cols-3">
        <TabsTrigger value="broker" className="px-1">מתווכים ({count('broker')})</TabsTrigger><TabsTrigger value="developer" className="px-1">יזמים ({count('developer')})</TabsTrigger><TabsTrigger value="marketing" className="px-1">חברות שיווק ({count('marketing')})</TabsTrigger>
      </TabsList></Tabs>
      {group === 'broker' && <BrokerScannerPanel prioritySort={prioritySort} onPrioritySort={() => setPrioritySort(nextDiscoverySort)} />}
    </div>
    {q.isLoading ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /> : q.isError && !q.data ? <ContactReadError error={q.error} retry={() => void q.refetch()} /> : shown.length === 0 ? <p className="text-base text-muted-foreground">אין שליחות בלשונית זו.</p> :
      <ul className="space-y-3">{shown.slice(0, visibleCount).map(b => { const thread = threads.filter(t => t.user_id === b.user_id); const isOpen = openKey === b.user_id;
        const latest = thread[0];
        const steps = invitationTimeline(b, thread, (events.data ?? []).filter(e => e.broker_id === b.user_id));
        // The card shows the latest thing that happened with this broker, by us or by them, with its day and time.
        const last = steps[steps.length - 1];
        const statusLabel = last?.label ?? (latest ? STATUS[latest.status] ?? latest.status : 'נשלח');
        const statusAt = last?.at ?? latest?.sent_at;
        const end = <span className="flex min-w-0 items-center gap-1.5"><span className={`max-w-[11rem] truncate whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold ${b.first_login_at ? 'bg-success/15 text-success' : 'bg-muted text-muted-foreground'}`} title={statusLabel}>{statusLabel}</span>{statusAt && <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{new Date(statusAt).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>}</span>;
        return <BrokerRow key={b.user_id} b={b} marketing={marketing.data?.get(b.user_id)} collapse={{ open: isOpen, end, onToggle: () => toggleOpen(b.user_id) }} extra={isOpen ? <div className="space-y-2 border-t border-border/60 pt-2">
          <ol aria-label="סטטוסים" className="space-y-1 text-sm">{steps.map((st, i) => <li key={i} className="flex items-center justify-between gap-2"><span className="min-w-0 truncate">{st.label}</span><span className="shrink-0 tabular-nums text-muted-foreground">{new Date(st.at).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })}</span></li>)}</ol>
          {thread.length > 0 && <div className="space-y-2 rounded-md bg-muted/20 p-3 text-sm">{thread.map(item => <div key={invitationHistoryKey(item)} className="space-y-2"><SendHistoryContent item={item} />{item.followups.map(f => <div key={invitationHistoryKey(f)} className="space-y-2 border-t border-border/60 pt-3"><p className="font-semibold">הודעת המשך · {STATUS[f.status] ?? f.status}</p><SendHistoryContent item={f} /></div>)}</div>)}</div>}
        </div> : null} />; })}</ul>}
    {visibleCount < shown.length && <div className="flex justify-center"><Button variant="outline" onClick={() => setVisibleCount(count => count + 100)}>הצגת עוד ({shown.length - visibleCount})</Button></div>}
  </div>;
}

type ImportItem = { id: string; kind: 'developer' | 'broker'; name: string; logo_url: string | null; avatar_url?: string | null; workspace_owner_id?: string | null; public_user_id?: string | null; source_url?: string | null; agency_imported: boolean; agency_name?: string | null; projects: number; yad2_total?: number | null; imported_at: string; status?: string; error?: string | null };

/** Row identity shown inside the name cell: saved office/company logo first, then the profile photo. No placeholder when neither exists. */
function ImportIdentityImage({ item }: { item: ImportItem }) {
  if (item.kind === 'developer' && item.logo_url) return <DeveloperLogo name={item.name} logoUrl={item.logo_url} className="h-8 w-8" />;
  if (item.logo_url) return <img src={item.logo_url} alt={`לוגו ${item.name || ''}`} className="h-8 w-8 shrink-0 rounded-md object-contain" />;
  if (item.avatar_url) return <img src={item.avatar_url} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" />;
  return null;
}

/** Properties/projects count. While the import is still running the number sits centered inside a spinning loader ring. */
function ImportCount({ item, running }: { item: ImportItem; running: boolean }) {
  const label = item.kind === 'developer' ? 'פרויקטים' : 'נכסים';
  return <span role={running ? 'img' : undefined} aria-label={running ? `${label} נטענים · ${item.projects}` : undefined} className="relative inline-grid h-9 min-w-9 place-items-center px-1">
    {running && <span aria-hidden="true" className="absolute inset-0 animate-spin rounded-full border-2 border-primary/25 border-t-primary motion-reduce:animate-none" />}
    <span className={`text-sm font-bold tabular-nums ${!running && item.status === 'failed' ? 'text-destructive' : ''}`} title={!running && item.status === 'failed' && item.error ? brokerUserError(item.error) : undefined}><span dir="ltr">{importRatioLabel(item.projects, item.yad2_total)}</span></span>
  </span>;
}

export function useImportHistoryRows(enabled = true) {
  const gate = useAdminGate();
  return useQuery({ queryKey: ['broker-import-history', gate.uid], enabled: enabled && gate.enabled, retry: false, staleTime: 5 * 60_000, queryFn: () => invoke<{ items: ImportItem[] }>('admin-broker-contact', { action: 'imports' }) });
}

/** A long press on an import row selects its account, like the cards in the other tabs. */
function SelectableImportRow({ owner, children }: { owner?: string | null; children: ReactNode }) {
  const pick = useSelectableCard(owner ?? '');
  return <tr {...pick.props} aria-selected={pick.selected || undefined} className={pick.selected ? 'bg-primary/10' : undefined}>{children}</tr>;
}

export function ImportHistory({ search = emptyImportSearch, active = true }: { search?: ImportSearch; active?: boolean }) {
  const { data: progress } = useAdminImportJobs(active);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { activeWorkspaceId, setActiveWorkspace } = useWorkspace();
  const [deleting, setDeleting] = useState<ImportItem | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const remove = useMutation({
    mutationFn: (item: ImportItem) => invoke('admin-broker-contact', { action: 'delete_import', record_id: item.id }),
    onSuccess: () => { setDeleting(null); toast.success('הרשומה נמחקה מהיסטוריית היבוא'); void qc.invalidateQueries({ queryKey: ['broker-import-history'] }); },
    onError: (error: Error) => toast.error(error.message),
  });
  const openInventory = async (item: ImportItem) => {
    if (!item.workspace_owner_id) return;
    const origin = { ...returnState(), importHistoryReturn: true, previousWorkspaceId: activeWorkspaceId };
    setOpening(item.id);
    try { await setActiveWorkspace(item.workspace_owner_id); navigate(item.kind === 'developer' ? '/developer-dashboard' : '/clients/all?view=properties', { state: origin }); }
    catch { /* workspace provider shows authorization errors */ }
    finally { setOpening(null); }
  };
  const q = useImportHistoryRows(active);
  useEffect(() => { if (!active || progress?.[0]?.status !== 'running') return; const timer = setInterval(() => void q.refetch(), 30000); return () => clearInterval(timer); }, [active, progress?.[0]?.status, q.refetch]);
  const [kind, setKind] = useState<'broker' | 'developer'>(() => readSuperAdminViewState().importKind ?? 'broker');
  useEffect(() => saveSuperAdminViewState({ importKind: kind }), [kind]);
  const allImports = q.data?.items ?? [];
  const activeIds = activeImportHistoryIds(allImports, progress);
  // Rows whose account was removed have no workspace and render grayed out: list them last and leave them out of tab counts.
  const isRemoved = (i: ImportItem) => !i.workspace_owner_id;
  const searching = search.text.trim() || search.kind !== 'all';
  const items = allImports.filter(i => (searching || i.kind === kind) && matchesImportSearch({ ...i }, { ...search, channel: 'all', whatsapp: 'all' })).sort((a, b) => Number(isRemoved(a)) - Number(isRemoved(b)));
  const [visibleCount, setVisibleCount] = useState(100);
  useEffect(() => setVisibleCount(100), [kind, search]);
  const selection = useAdminSelection();
  const ownersKey = [...new Set(items.map(i => i.workspace_owner_id).filter(Boolean))].join(',');
  useEffect(() => { if (active) selection?.reportVisible(ownersKey ? ownersKey.split(',') : []); }, [ownersKey, active]); // eslint-disable-line react-hooks/exhaustive-deps
  const kindTabs = <Tabs value={kind} onValueChange={v => setKind(v as 'broker' | 'developer')} dir="rtl" className="mb-3"><TabsList secondary className="grid w-full grid-cols-2"><TabsTrigger value="broker">מתווכים ({allImports.filter(i => i.kind === 'broker' && !isRemoved(i)).length})</TabsTrigger><TabsTrigger value="developer">יזמים ({allImports.filter(i => i.kind === 'developer' && !isRemoved(i)).length})</TabsTrigger></TabsList></Tabs>;
  if (q.isLoading) return <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />;
  if (q.isError && !q.data) return <ContactReadError error={q.error} retry={() => void q.refetch()} />;
  if (!items.length) return <div>{kindTabs}<p className="text-base text-muted-foreground">אין יבואים בלשונית זו.</p></div>;
  return <div>{kindTabs}<div className="overflow-x-auto rounded-xl border border-border/70">
    <table className="w-full min-w-[380px] text-right text-sm">
      <thead className="bg-muted/50 text-muted-foreground"><tr><th className="p-2 font-semibold">שם</th><th className="p-2 font-semibold">{kind === 'developer' ? 'פרויקטים' : 'נכסים'}</th><th className="p-2 font-semibold">תאריך</th><th className="p-2"><span className="sr-only">מחיקת רשומה</span></th></tr></thead>
      <tbody className="divide-y divide-border/70">{items.slice(0, visibleCount).map(i => <SelectableImportRow key={`${i.kind}-${i.id}`} owner={i.workspace_owner_id}>
        <td className="p-2"><Button variant="ghost" className="h-auto justify-start gap-2 p-0 text-right font-bold whitespace-normal" disabled={!i.workspace_owner_id || opening !== null} aria-label={`פתיחת ${i.kind === 'developer' ? 'הפרויקטים' : 'הנכסים'} של ${i.name}`} onClick={() => void openInventory(i)}><ImportIdentityImage item={i} /><span>{i.name || 'ללא שם'}</span>{opening === i.id && <Loader2 className="h-4 w-4 animate-spin" />}</Button></td>
        <td className="p-2"><ImportCount item={i} running={activeIds.has(i.id)} /></td>
        <td className="p-2 whitespace-nowrap">{new Date(i.imported_at).toLocaleDateString('he-IL')}</td>
        <td className="p-2"><Button variant="ghost" size="icon" className="text-destructive" title="מחיקת רשומה מההיסטוריה" aria-label={`מחיקת רשומת היבוא של ${i.name}`} onClick={() => setDeleting(i)}><Trash2 className="h-4 w-4" /></Button></td>
      </SelectableImportRow>)}</tbody>
    </table>
    {visibleCount < items.length && <div className="flex justify-center border-t border-border/70 p-3"><Button variant="outline" onClick={() => setVisibleCount(count => count + 100)}>הצגת עוד ({items.length - visibleCount})</Button></div>}
    <Dialog open={!!deleting} onOpenChange={open => { if (!open && !remove.isPending) setDeleting(null); }}><DialogContent dir="rtl"><DialogHeader><DialogTitle>מחיקת רשומה מההיסטוריה</DialogTitle></DialogHeader><p>למחוק את רשומת היבוא של {deleting?.name}? החשבון, הפרויקטים והנכסים יישארו ללא שינוי.</p><DialogFooter className="flex-row justify-between sm:justify-between"><Button variant="outline" disabled={remove.isPending} onClick={() => setDeleting(null)}>ביטול</Button><Button variant="destructive" disabled={remove.isPending} onClick={() => { if (deleting) remove.mutate(deleting); }}>{remove.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}מחיקה</Button></DialogFooter></DialogContent></Dialog>
  </div></div>;
}

/** Silently imported accounts awaiting their first successful invitation. */
export function usePendingInvitations(enabled = true, poll = true) {
  const gate = useAdminGate();
  return useQuery({ queryKey: ['broker-contact-queue', gate.uid], enabled: enabled && gate.enabled, retry: false, staleTime: 5 * 60_000, queryFn: () => invoke<{ brokers: ContactBroker[] }>('admin-broker-contact', { action: 'list' }), refetchOnWindowFocus: false, refetchInterval: poll ? 60000 : false });
}

function PendingInvitations({ search, active = true }: { search: ImportSearch; active?: boolean }) {
  const q = usePendingInvitations(active);
  const notes = useAdminAccountNotes();
  const all = newestImportsFirst((q.data?.brokers ?? []).map(row => ({ ...row, active_note: isActiveNote(notes.data?.get(row.user_id)) })));
  const gate = useAdminGate();
  const [pendingFilter, setPendingFilter] = useState<PendingBrokerFilter>(() => readSuperAdminViewState().pendingFilter ?? 'all');
  useEffect(() => saveSuperAdminViewState({ pendingFilter }), [pendingFilter]);
  const scanner = useQuery({ queryKey: ['broker-wa-scanner', gate.uid], enabled: active && gate.enabled, retry: false, staleTime: 30000, queryFn: () => scannerCall({ action: 'status' }), refetchInterval: 30000 });
  const [group, setGroup] = useState<RecipientGroup>(() => readSuperAdminViewState().pendingGroup ?? 'broker');
  useEffect(() => saveSuperAdminViewState({ pendingGroup: group }), [group]);
  const devIds = all.filter(b => b.is_developer).map(b => b.user_id);
  const marketing = useQuery({ queryKey: ['marketing-contacts', gate.uid, devIds.join(',')], enabled: active && devIds.length > 0, queryFn: async () => {
    const { data, error } = await supabase.rpc('admin_marketing_contacts', { _owners: devIds });
    if (error) throw error; return new Map((data ?? []).map(r => [r.owner_id, r as MarketingContact]));
  } });
  const groupOf = (b: ContactBroker) => recipientGroup({ recipient_kind: b.is_developer ? 'developer' : 'broker' }, marketing.data?.get(b.user_id)?.company_name);
  const count = (g: RecipientGroup) => all.filter(b => groupOf(b) === g).length;
  const searching = search.text.trim() || search.kind !== 'all' || search.whatsapp !== 'all';
  const filtered = all.filter(b => (searching || groupOf(b) === group) && matchesImportSearch({ ...b, kind: groupOf(b) }, { ...search, channel: 'all' }));
  const states = new Map((scanner.data?.overview?.rows ?? []).map(row => [row.broker_id, row]));
  const counts = pendingBrokerCounts(filtered, states);
  const brokers = filtered.filter(row => matchesPendingBroker(row, pendingFilter, states));
  const [visibleCount, setVisibleCount] = useState(100);
  useEffect(() => setVisibleCount(100), [group, pendingFilter, search]);
  const selection = useAdminSelection();
  const brokersKey = brokers.map(b => b.user_id).join(',');
  useEffect(() => { if (active) selection?.reportVisible(brokersKey ? brokersKey.split(',') : []); }, [brokersKey, active]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="space-y-4">
    {/* Exact 6px hero gap + 60px primary tab band. Keep both the secondary
        tabs and scanner in one opaque sticky band inside the list scrollport. */}
    <div data-import-secondary-tabs className="sticky top-[66px] z-20 space-y-4 bg-background pb-4 has-[[data-scanner-open]]:static">
      <Tabs value={group} onValueChange={v => setGroup(v as RecipientGroup)} dir="rtl"><TabsList secondary className="grid w-full grid-cols-3">
        <TabsTrigger value="broker" className="px-1">מתווכים ({count('broker')})</TabsTrigger><TabsTrigger value="developer" className="px-1">יזמים ({count('developer')})</TabsTrigger><TabsTrigger value="marketing" className="px-1">חברות שיווק ({count('marketing')})</TabsTrigger>
      </TabsList></Tabs>
      {group === 'broker' && <BrokerScannerPanel filter={pendingFilter} onFilterChange={value => { if (!isReplyModeFilter(value) && !isDeliveryFilter(value) && !isReplySignalFilter(value)) setPendingFilter(value); }} filterCounts={counts} totalCount={filtered.length} />}
    </div>
    {q.isLoading ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /> : q.isError && !q.data ? <ContactReadError error={q.error} retry={() => void q.refetch()} /> : brokers.length === 0 ? <p className="text-base text-muted-foreground">אין חשבונות שממתינים להזמנה ראשונה.</p> :
      <ul className="space-y-3">{brokers.slice(0, visibleCount).map(b => <BrokerRow key={b.user_id} b={b} marketing={marketing.data?.get(b.user_id)} />)}</ul>}
    {visibleCount < brokers.length && <div className="flex justify-center"><Button variant="outline" onClick={() => setVisibleCount(count => count + 100)}>הצגת עוד ({brokers.length - visibleCount})</Button></div>}
  </div>;
}

/** The special broker toolbar (scan line, invites, gender, registry, filters) for the users page waiting tab.
 * Reports the waiting accounts that match its filter, or null when nothing is filtered. */
export function PendingBrokerToolbar({ onMatch, waitingIds, leading }: { onMatch: (ids: string[] | null) => void; waitingIds?: string[]; leading?: ReactNode }) {
  const q = usePendingInvitations(true);
  const gate = useAdminGate();
  const [pendingFilter, setPendingFilter] = useState<PendingBrokerFilter | ReplyModeFilter | DeliveryFilter | ReplySignalFilter>(() => (readSuperAdminViewState().pendingFilter as PendingBrokerFilter | ReplyModeFilter | DeliveryFilter | ReplySignalFilter | undefined) ?? 'all');
  useEffect(() => saveSuperAdminViewState({ pendingFilter: pendingFilter as PendingBrokerFilter }), [pendingFilter]);
  const scanner = useQuery({ queryKey: ['broker-wa-scanner', gate.uid], enabled: gate.enabled, retry: false, staleTime: 30000, queryFn: () => scannerCall({ action: 'status' }), refetchInterval: 30000 });
  const rows = (q.data?.brokers ?? []).filter(b => !b.is_developer);
  const states = new Map((scanner.data?.overview?.rows ?? []).map(row => [row.broker_id, row]));
  const counts = pendingBrokerCounts(rows, states);
  // The automatic reply mode of every waiting account: its client card in my CRM by phone digits, else my workspace default.
  const { settings } = usePlatformSettings();
  const norm = (p: string | null | undefined) => { const d = String(p ?? '').replace(/\D/g, ''); return d.startsWith('0') ? `972${d.slice(1)}` : d; };
  const phones = [...new Set(rows.map(b => norm(b.phone ?? b.whatsapp_phone)).filter(d => d.length >= 11))].sort();
  const leadModes = useQuery({
    queryKey: ['admin-user-leads', 'all-modes', phones.length, phones[0], phones[phones.length - 1]], enabled: gate.enabled && phones.length > 0, staleTime: 60_000, retry: false,
    queryFn: async () => {
      // The server returns at most 1000 rows a call, so the phones go in pieces of 400.
      type Row = { id: string; phone_number: string | null; rita_mode: string | null; ai_autopilot: boolean | null };
      const out = new Map<string, Row>();
      for (let i = 0; i < phones.length; i += 400) {
        const { data, error } = await supabase.rpc('admin_leads_by_digits' as never, { _digits: phones.slice(i, i + 400) } as never);
        if (error) return new Map<string, Row>();
        for (const l of (data ?? []) as Row[]) out.set(norm(l.phone_number), l);
      }
      return out;
    },
  });
  const modeOf = (b: { phone: string | null; whatsapp_phone?: string | null }): ReplyModeFilter => {
    const lead = leadModes.data?.get(norm(b.phone ?? b.whatsapp_phone));
    const mode = resolveRitaMode(lead?.rita_mode, lead?.ai_autopilot, workspaceRitaMode(settings));
    return replyModeKey(mode, ritaIdentityFor(settings.extra as Record<string, unknown> | undefined, lead ? [`lead:${lead.id}`] : []));
  };
  const modeCounts = Object.fromEntries(replyModeOptions.map(([key]) => [key, 0])) as Record<ReplyModeFilter, number>;
  if (leadModes.data) for (const b of rows) modeCounts[modeOf(b)] += 1;
  // The WhatsApp state of the latest official invitation or Rita message, the same one the ticks on the card show.
  const delivery = useQuery({
    queryKey: ['admin-invite-delivery'], enabled: gate.enabled, staleTime: 15_000, refetchInterval: 20_000, retry: false,
    queryFn: fetchInviteDelivery,
  });
  const deliveryCounts = Object.fromEntries(deliveryOptions.map(([key]) => [key, 0])) as Record<DeliveryFilter, number>;
  // Every account in the waiting tab, invited ones included: the not yet invited list alone has no ticks to count.
  const deliveryIds = waitingIds ?? rows.map(b => b.user_id);
  if (delivery.data) for (const id of deliveryIds) { const k = deliveryKey(delivery.data.get(id)?.status); if (k) deliveryCounts[k] += 1; }
  // Answered yes, answered no or asked to be removed, and chats of 4 messages or more, for every waiting account.
  const replies = useQuery({
    queryKey: ['admin-broker-reply-signals'], enabled: gate.enabled, staleTime: 30_000, refetchInterval: 60_000, retry: false,
    queryFn: async () => { const { data, error } = await (supabase as any).rpc('super_admin_broker_reply_signals'); if (error) throw error; return new Map(((data ?? []) as (ReplySignal & { broker_id: string })[]).map(r => [r.broker_id, r])); },
  });
  const replyCounts = Object.fromEntries(replySignalOptions.map(([key]) => [key, 0])) as Record<ReplySignalFilter, number>;
  if (replies.data) for (const id of deliveryIds) for (const [key] of replySignalOptions) if (matchesReplySignal(replies.data.get(id), key)) replyCounts[key] += 1;
  const matching = pendingFilter === 'all' ? [] : isReplySignalFilter(pendingFilter) ? deliveryIds.filter(id => matchesReplySignal(replies.data?.get(id), pendingFilter)).map(user_id => ({ user_id })) : isDeliveryFilter(pendingFilter) ? deliveryIds.filter(id => deliveryKey(delivery.data?.get(id)?.status) === pendingFilter).map(user_id => ({ user_id })) : isReplyModeFilter(pendingFilter) ? rows.filter(b => leadModes.data && modeOf(b) === pendingFilter) : rows.filter(row => matchesPendingBroker(row, pendingFilter, states));
  const key = matching.map(b => b.user_id).join(',');
  useEffect(() => { onMatch(pendingFilter === 'all' ? null : key ? key.split(',') : []); }, [pendingFilter, key]); // eslint-disable-line react-hooks/exhaustive-deps
  const label = [...pendingBrokerOptions, ...replyModeOptions, ...deliveryOptions, ...replySignalOptions].find(([k]) => k === pendingFilter)?.[1];
  const shown = key ? key.split(',').length : 0;
  // The chosen filter stays visible above the list, with how many it shows, so a selection never looks like nothing happened.
  return <>
    <BrokerScannerPanel leading={leading} filter={pendingFilter} onFilterChange={value => { setPendingFilter(value); window.scrollTo({ top: 0, behavior: 'smooth' }); }} filterCounts={counts} totalCount={rows.length} modeCounts={leadModes.data ? modeCounts : undefined} deliveryCounts={delivery.data ? deliveryCounts : undefined} replyCounts={replies.data ? replyCounts : undefined} />
    {pendingFilter !== 'all' && label && <div role="status" className="mt-1.5 flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1 text-sm">
      <span className="min-w-0 flex-1 truncate">מוצגים רק: <b>{label}</b> ({shown})</span>
      <button type="button" className="shrink-0 rounded-full p-0.5 hover:bg-primary/15" aria-label="ביטול הסינון" title="ביטול הסינון" onClick={() => setPendingFilter('all')}><X className="h-4 w-4" /></button>
    </div>}
    {(pendingFilter === 'delivery_sent' || pendingFilter === 'delivery_failed') && shown > 0 && <DeliveryRecheck ids={key.split(',')} />}
  </>;
}

/**
 * Undelivered WhatsApp: one tap re-checks each broker's number in Yad2 from the scanner line.
 * A new number replaces the saved one everywhere and the invitation goes out again; no new number moves the broker to the archive.
 */
function DeliveryRecheck({ ids }: { ids: string[] }) {
  const qc = useQueryClient();
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const start = useMutation({
    mutationFn: async () => { const { data, error } = await supabase.rpc('start_broker_wa_auto_recheck_for' as never, { _ids: ids } as never); if (error) throw error; return data as unknown as { ok: boolean; started?: number; archived?: number; busy?: number; skipped?: number; error?: string }; },
    onSuccess: data => {
      if (!data.ok) { toast.error('קו הסריקה לא פעיל כרגע. יש לחבר אותו מחדש בפאנל קו הסריקה'); return; }
      setStartedAt(Date.now());
      const parts = [data.started ? `${data.started} בבדיקה ביד 2` : '', data.archived ? `${data.archived} בלי מודעה ביד 2 הועברו לארכיון` : '', data.busy ? `${data.busy} כבר נבדקו לאחרונה` : ''].filter(Boolean);
      toast.success(parts.join(' · ') || 'אין מתווכים לבדיקה');
      void qc.invalidateQueries({ queryKey: ['broker-wa-recheck-status'] });
      void qc.invalidateQueries({ queryKey: ['admin-invite-delivery'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const status = useQuery({
    queryKey: ['broker-wa-recheck-status', ids.join(',')],
    queryFn: async () => { const { data, error } = await supabase.rpc('get_broker_wa_recheck_status' as never, { _ids: ids } as never); if (error) throw error; return (data ?? []) as unknown as { broker_id: string; job_status: string; result: string | null; auto_outcome: string | null; auto_resend_status: string | null }[]; },
    refetchInterval: q => ((q.state.data as { job_status: string }[] | undefined)?.some(r => ['pending_source', 'reading_source', 'ready', 'sending', 'awaiting_reply'].includes(r.job_status)) || (startedAt && Date.now() - startedAt < 120_000) ? 15_000 : false),
  });
  const rows = status.data ?? [];
  const checking = rows.filter(r => ['pending_source', 'reading_source', 'ready', 'sending', 'awaiting_reply'].includes(r.job_status)).length;
  const replaced = rows.filter(r => r.auto_outcome === 'number_replaced').length;
  const resent = rows.filter(r => r.auto_resend_status === 'sent').length;
  const archived = rows.filter(r => r.auto_outcome === 'archived' || r.auto_outcome === 'archived_no_number').length;
  return <div className="mt-1.5 space-y-1.5">
    <Button size="sm" className="btn-green-3d w-full" disabled={start.isPending || checking > 0} onClick={() => start.mutate()}>
      {start.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : checking > 0 ? `בבדיקה ביד 2 (${checking})` : `בדיקה ועדכון של ${ids.length} מתווכים`}
    </Button>
    {rows.length > 0 && <p role="status" className="text-center text-xs text-muted-foreground">
      {checking > 0 && <>בבדיקה {checking} · </>}<span className="text-lead-whatsapp">מספר חדש {replaced}{resent ? `, נשלחו שוב ${resent}` : ''}</span> · הועברו לארכיון {archived}
    </p>}
  </div>;
}

export type BrokerContactView = 'pending' | 'imports' | 'sends';

export function BrokerContactQueueCard({ view = 'pending', search = emptyImportSearch, active = true }: { view?: BrokerContactView; search?: ImportSearch; active?: boolean }) {
  return <section dir="rtl" className="pb-5 text-right">
    {view === 'pending' ? <PendingInvitations search={search} active={active} /> : view === 'imports' ? <ImportHistory search={search} active={active} /> : <SendHistory search={search} active={active} />}
  </section>;
}
