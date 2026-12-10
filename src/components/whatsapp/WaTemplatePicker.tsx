import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { WaFeatureTile } from '@/components/campaigns/waFeatureIcons';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AudioLines, Building2, Sparkles, NotebookPen, FilePlus2, Loader2, MessagesSquare, MessageSquareText, Mic, Paperclip, PhoneCall, Save, Send, Tags, Trash2, X } from 'lucide-react';
import { canShowWaContentEditor } from '@/lib/waComposerVisibility';
import { waCallPreparationReady } from '@/lib/waCallPreparation';
import { CompactIvrStrip } from '@/components/campaigns/CompactIvrStrip';
import { openRitaAction } from '@/lib/whatsappRitaActionEvents';
import { Button } from '@/components/ui/button';
import { ActiveConversationRecipients } from './ActiveConversationRecipients';
import { personalizationTagsFor, dedupeTemplates, rebrandTemplateText, templatesForAudience, waTemplateLabel, type WaTemplateAudience } from '@/lib/waTemplateCatalog';
import { useMetaWaTemplates, renderTemplateBody, templateVariableKeys, type MetaWaTemplate } from '@/hooks/useMetaWaTemplates';
import { templateParamDefault, propertyTemplateParam } from '@/lib/waTemplatePersonalization';
import { campaignPropertyPromo, type CampaignMessageProperty } from '@/lib/campaignMessageProperty';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { BrokerTemplateCreator } from './BrokerTemplateCreator';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { approvedInitialTemplates } from '@/lib/whatsappInitialTemplates';
import { CampaignMessagePropertyPicker } from '@/components/campaigns/CampaignMessagePropertyPicker';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { campaignNameFromContent } from '@/lib/whatsappCampaignOptions';
import { readPersonalWaDrafts, savePersonalWaDraft } from '@/lib/personalWhatsAppDrafts.functions';
import { WhatsAppIcon } from '@/components/properties/WhatsAppIcon';
import { toast } from 'sonner';
import { startRitaCall } from '@/lib/ritaVoice.functions';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { deleteOfficialSentItems, deletePersonalSentItems } from '@/lib/sentItems.functions';
import { canDeleteOfficialSentStatus, canDeletePersonalSentStatus } from '@/lib/sentItemsPolicy';

// Ready consent wording for new Meta submissions; never treated as approved until Meta confirms.
const CONSENT_STARTERS = [
  { key: 'property', title: 'עדכון על נכס', body: 'שלום, כאן ריטה מ-TORAFF. יש לי עדכון קצר על נכס שיכול להתאים לך. האם אפשר להתקשר אליך לשיחה קצרה? השב כן לאישור.' },
  { key: 'needs', title: 'היכרות וצרכים', body: 'היי, כאן ריטה מ-TORAFF. אשמח לשיחת טלפון קצרה כדי להבין מה אתה מחפש ולהציע נכסים מתאימים. מתאים לך שנתקשר? השב כן לאישור.' },
] as const;

export type WaTemplateSelection = { name: string; language: string; body_params: string[] };
type OfficialDraft = { id: string; name: string; body: string; template: WaTemplateSelection | null };
type HistoryRow = { id: string; ids: string[]; name: string; body: string; status: string };
type RootMode = '' | 'free' | 'property' | 'templates' | 'active' | 'drafts' | 'sent' | 'precall' | 'recorded' | 'rita_chat' | 'deal_update' | 'brand';

type Props = {
  localDraftKey?: string | undefined;
  onAttachFile?: () => void;
  onAttachAudio?: (file: File) => void;
  attachmentDisabled?: boolean;
  value: WaTemplateSelection | null;
  onChange: (v: WaTemplateSelection | null) => void;
  showTokenHint?: boolean;
  campaignOnly?: boolean;
  audience?: WaTemplateAudience;
  onBodyChange?: (body: string) => void;
  property?: CampaignMessageProperty | null;
  onPropertyChange?: (property: CampaignMessageProperty | null) => void;
  account?: 'official' | 'personal';
  activeConversation?: boolean;
  onActiveConversationChange?: (active: boolean) => void;
  activeBody?: string;
  onActiveBodyChange?: (body: string) => void;
  onCallReadinessChange?: (ready: boolean | null) => void;
  /** Personal destination; story hides call invitations and conversation tools. */
  destination?: 'group' | 'status' | 'contact';
};

const SYSTEM_TEMPLATE = /(otp|verif|auth|code|login|reminder|tour|meeting|call|invitation_to_realestate_brokers|invite|wallet|payment|receipt|dispute|license|integration_test|hello_world|lead_alert|notification)/i;

/** One campaign content menu: property, immutable built-ins, drafts, history and active-session text. */
export const WaTemplatePicker = ({ value, onChange, campaignOnly = false, audience, onBodyChange, property, onPropertyChange, account = 'official', activeConversation = false, onActiveConversationChange, activeBody = '', onActiveBodyChange, destination, onAttachFile, onAttachAudio, attachmentDisabled = false, onCallReadinessChange, localDraftKey }: Props) => {
  const ownerId = useActiveWorkspaceOwnerId();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [contentMode, setContentMode] = useState<'template' | 'property' | 'active'>('template');
  const [opened, setOpened] = useState<HistoryRow | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const removeOfficial = useServerFn(deleteOfficialSentItems);
  const removePersonal = useServerFn(deletePersonalSentItems);
  const [rootMode, setRootMode] = useState<RootMode>('');
  const [draftComposer, setDraftComposer] = useState(false);
  useEffect(() => { if (destination === 'status' && (rootMode === 'precall' || rootMode === 'rita_chat' || rootMode === 'active')) { setRootMode(''); onCallReadinessChange?.(null); } }, [destination]);
  const [activeAvailable, setActiveAvailable] = useState(false);
  const [callTopic, setCallTopic] = useState('');
  const [consentDraft, setConsentDraft] = useState<string | null>(null);
  const [demoConfirm, setDemoConfirm] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const demoCall = useServerFn(startRitaCall);
  async function runDemoCall() {
    setDemoBusy(true);
    try {
      await demoCall({ data: { demo: true, call_role: 'general_inbound', source: 'campaign_demo_call', record_call: false, instructions: `שיחת הדגמה למתווך לפני קמפיין. נושא השיחה וההנחיות: ${callTopic.trim()}` } });
      toast.success('ריטה מחייגת כעת למספר שלך');
    } catch (e) { toast.error(e instanceof Error ? e.message : 'שיחת ההדגמה נכשלה'); }
    finally { setDemoBusy(false); }
  }
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const [activeRecipients, setActiveRecipients] = useState<string[]>([]);
  const [activeFiles, setActiveFiles] = useState<File[]>([]);
  const activeFilesRef = useRef<HTMLInputElement>(null);
  const [officialDrafts, setOfficialDrafts] = useState<OfficialDraft[]>([]);
  const readPersonal = useServerFn(readPersonalWaDrafts);
  const savePersonal = useServerFn(savePersonalWaDraft);
  const { data: allTemplates, isLoading, error } = useMetaWaTemplates();
  const templates = useMemo(() => {
    if (!allTemplates) return allTemplates;
    const base = campaignOnly ? allTemplates.filter(t => !SYSTEM_TEMPLATE.test(t.name)) : allTemplates;
    return audience ? templatesForAudience(base, audience) : dedupeTemplates(base);
  }, [allTemplates, campaignOnly, audience]);
  const selected: MetaWaTemplate | undefined = useMemo(() => templates?.find(t => t.name === value?.name && t.language === value?.language), [templates, value]);
  const selectedKeys = useMemo(() => templateVariableKeys(selected?.body_text ?? ''), [selected]);
  const preview = selected ? rebrandTemplateText(renderTemplateBody(selected.body_text, value?.body_params ?? [])) : '';
  // Only provider-confirmed templates may be used outside Meta's service window.
  const consentTemplates = (allTemplates ?? []).filter(t => /call|phone|precall/i.test(t.name) && /הסכמ|להתקשר|שיחה.*טלפון|לחייג/.test(t.body_text));
  const consentTemplate = consentTemplates.find(t => t.name === value?.name && t.language === value?.language);
  const consentBody = consentTemplate ? renderTemplateBody(consentTemplate.body_text, value?.body_params ?? []) : '';
  const callReady = waCallPreparationReady(callTopic, !!consentTemplate && templateVariableKeys(consentTemplate.body_text).every((_, index) => !!value?.body_params[index]?.trim()));
  useEffect(() => { onCallReadinessChange?.(rootMode === 'precall' ? callReady : null); }, [rootMode, callReady, onCallReadinessChange]);
  const officialHistory = useQuery({
    queryKey: ['official-wa-message-history', ownerId, user?.id],
    enabled: campaignOnly && account === 'official' && !!ownerId && !!user,
    staleTime: 30000,
    queryFn: async (): Promise<HistoryRow[]> => {
      const { data, error } = await supabase.from('campaign_logs').select('id,campaign_name,message_body,status').eq('workspace_owner_id', ownerId ?? '').eq('channel', 'whatsapp').order('created_at', { ascending: false }).limit(100);
      if (error) throw error;
      const grouped = new Map<string, HistoryRow>();
      for (const row of data ?? []) {
        const key = `${row.campaign_name}|${row.message_body}`;
        const existing = grouped.get(key);
        if (existing) existing.ids.push(row.id);
        else grouped.set(key, { id: row.id, ids: [row.id], name: row.campaign_name, body: row.message_body ?? '', status: row.status });
      }
      return [...grouped.values()];
    },
  });
  const personalHistory = useQuery({
    queryKey: ['personal-wa-drafts', ownerId, user?.id],
    enabled: campaignOnly && account === 'personal' && !!ownerId && !!user,
    staleTime: 60000,
    retry: false,
    queryFn: () => readPersonal({ data: { workspace: ownerId ?? '' } }),
  });
  const storage = `toraff-official-wa-drafts:${user?.id}:${ownerId}`;

  useEffect(() => { if (activeConversation && !rootMode) { setContentMode('active'); setRootMode('active'); } }, [activeConversation]);
  useEffect(() => { if (selected && contentMode !== 'active') onBodyChange?.(preview); }, [selected, contentMode, preview, onBodyChange]);
  useEffect(() => {
    if (account === 'personal' && localDraftKey) return;
    onChange(null); onBodyChange?.(''); setContentMode('template'); setRootMode(''); setDraftComposer(false); setActiveRecipients([]); setActiveFiles([]); setOfficialDrafts([]); setOpened(null); onActiveConversationChange?.(false);
    if (account === 'official') {
      try {
        const rows: unknown = JSON.parse(sessionStorage.getItem(storage) ?? '[]');
        if (Array.isArray(rows)) setOfficialDrafts(rows.filter((row): row is OfficialDraft => row && typeof row.id === 'string' && typeof row.name === 'string' && typeof row.body === 'string' && (row.template === null || (row.template && typeof row.template.name === 'string' && typeof row.template.language === 'string' && Array.isArray(row.template.body_params)))).slice(0, 50));
      } catch { /* private-mode storage is optional */ }
    }
  }, [ownerId]);
  useEffect(() => { if (!campaignOnly && !value && templates?.[0]) { const row = templates[0]; onChange({ name: row.name, language: row.language, body_params: templateVariableKeys(row.body_text).map(templateParamDefault) }); } }, [campaignOnly, templates, value, onChange]);
  useEffect(() => { if (templates && value && !selected && !(rootMode === 'precall' && consentTemplate)) onChange(null); }, [templates, value, selected, onChange, rootMode, consentTemplate]);
  useEffect(() => {
    if (!value || !selected || property === undefined) return;
    const params = selectedKeys.map((key, index) => propertyTemplateParam(key, property) ?? value.body_params[index] ?? '');
    if (params.some((param, index) => param !== value.body_params[index])) onChange({ ...value, body_params: params });
  }, [property, selected, selectedKeys, value, onChange]);

  const [composerReady, setComposerReady] = useState<string | null>(null);
  useEffect(() => {
    if (!localDraftKey) return;
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(localDraftKey) ?? 'null');
      if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
        const row = saved as Record<string, unknown>;
        const mode = row['rootMode'];
        if (typeof mode === 'string' && ['', 'free', 'property', 'templates', 'active', 'drafts', 'sent', 'precall', 'recorded', 'rita_chat', 'deal_update'].includes(mode)) setRootMode(mode as RootMode);
        if (row['contentMode'] === 'template' || row['contentMode'] === 'property' || row['contentMode'] === 'active') setContentMode(row['contentMode']);
        setDraftComposer(row['draftComposer'] === true);
        if (typeof row['callTopic'] === 'string') setCallTopic(row['callTopic']);
        if (typeof row['consentDraft'] === 'string') setConsentDraft(row['consentDraft']);
      }
    } catch { /* optional local draft */ }
    setComposerReady(localDraftKey);
  }, [localDraftKey]);
  useEffect(() => {
    if (!localDraftKey || composerReady !== localDraftKey) return;
    try { localStorage.setItem(localDraftKey, JSON.stringify({ rootMode, contentMode, draftComposer, callTopic, consentDraft })); } catch { /* optional local draft */ }
  }, [localDraftKey, composerReady, rootMode, contentMode, draftComposer, callTopic, consentDraft]);
  const [showValidation, setShowValidation] = useState(false);
  useEffect(() => { const validate = () => setShowValidation(true); window.addEventListener('toraff:wa-validate', validate); return () => window.removeEventListener('toraff:wa-validate', validate); }, []);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const propertyCount = useQuery({
    queryKey: ['wa-campaign-property-count', ownerId],
    enabled: campaignOnly && !!ownerId,
    queryFn: async () => {
      const { count, error } = await supabase.from('listings').select('id', { count: 'exact', head: true }).eq('workspace_owner_id', ownerId ?? '');
      if (error) throw error;
      return count ?? 0;
    },
  });

  function chooseMode(mode: 'template' | 'property' | 'active') {
    setContentMode(mode);
    onActiveConversationChange?.(mode === 'active');
    onChange(null);
    onBodyChange?.(''); onActiveBodyChange?.('');
  }

  const pickInventoryProperty = useCallback((picked: CampaignMessageProperty | null) => {
    onPropertyChange?.(picked);
    const body = picked ? campaignPropertyPromo(picked) : '';
    onActiveBodyChange?.(body); onBodyChange?.(body);
    onActiveConversationChange?.(!!picked);
  }, [onPropertyChange, onActiveBodyChange, onBodyChange, onActiveConversationChange]);

  async function saveDraft() {
    const body = activeBody.trim() || preview.trim();
    if (!body) return;
    try {
      if (account === 'personal') {
        await savePersonal({ data: { workspace: ownerId ?? '', name: campaignNameFromContent(body), body } });
        await queryClient.invalidateQueries({ queryKey: ['personal-wa-drafts', ownerId, user?.id] });
      } else {
        const rows: OfficialDraft[] = [{ id: `draft:${crypto.randomUUID()}`, name: campaignNameFromContent(body), body, template: contentMode === 'active' ? null : value }, ...officialDrafts].slice(0, 50);
        setOfficialDrafts(rows);
        try { sessionStorage.setItem(storage, JSON.stringify(rows)); } catch { /* retain scoped in-memory draft */ }
      }
      setDraftComposer(false);
      toast.success('הטיוטה נשמרה');
    } catch { toast.error('שמירת הטיוטה נכשלה'); }
  }

  if (isLoading) return <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />טוען תבניות מאושרות...</div>;

  const drafts = account === 'personal' ? personalHistory.data?.drafts ?? [] : officialDrafts;
  const sent = account === 'personal' ? personalHistory.data?.sent ?? [] : officialHistory.data ?? [];
  const customTemplates = (templates ?? []).filter(t => t.name.startsWith('toraff_campaign_') && !/_female$/.test(t.name)).filter(t => !/_male$/.test(t.name) || (templates ?? []).some(other => other.name === `${t.name.slice(0, -5)}_female` && other.language === t.language));

  async function deleteOpened() {
    if (!opened || deleteBusy || !ownerId) return;
    setDeleteBusy(true);
    try {
      const remove = account === 'personal' ? removePersonal : removeOfficial;
      await remove({ data: { workspace: ownerId, ids: opened.ids } });
      await queryClient.invalidateQueries({ queryKey: account === 'personal' ? ['personal-wa-drafts', ownerId, user?.id] : ['official-wa-message-history', ownerId, user?.id] });
      setOpened(null); setDeleteConfirm(false);
      toast.success(opened.ids.length > 1 ? `${opened.ids.length} רשומות נמחקו לצמיתות` : 'ההודעה נמחקה לצמיתות');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'המחיקה נכשלה');
    } finally { setDeleteBusy(false); }
  }

  const pickDraft = (id: string) => {
    setDraftComposer(false);
    if (account === 'personal') {
      const draft = (personalHistory.data?.drafts ?? []).find(row => row.id === id);
      if (draft) { chooseMode('active'); setRootMode('drafts'); onActiveBodyChange?.(draft.body); onBodyChange?.(draft.body); }
    } else {
      const draft = officialDrafts.find(row => row.id === id);
      if (draft?.template) { chooseMode('template'); setRootMode('drafts'); onChange(draft.template); }
      else if (draft) { chooseMode('active'); setRootMode('drafts'); onActiveBodyChange?.(draft.body); onBodyChange?.(draft.body); }
    }
  };
  const withCount = (count?: number) => count && count > 0 ? ` (${count.toLocaleString('he-IL')})` : '';
  const approvedBuiltIns = approvedInitialTemplates(templates ?? []);
  const fieldClass = 'h-11 w-full bg-background text-[17px] font-bold';
  const menuClass = '[&_[role=option]]:text-[17px] [&_[role=option][data-state=checked]]:font-bold';
  const iconClass = 'h-4 w-4 shrink-0 !text-foreground';
  const showApprovedFallback = account === 'official' && contentMode === 'active' && rootMode !== 'precall';

  if (!campaignOnly) return <div className="space-y-3">
    <Select dir="rtl" value={value ? `${value.name}|${value.language}` : undefined} onValueChange={v => { const [name, language] = v.split('|'); if (!name || !language) return; const t = templates?.find(x => x.name === name && x.language === language); onChange({ name, language, body_params: templateVariableKeys(t?.body_text ?? '').map(templateParamDefault) }); }}>
      <SelectTrigger aria-label="מה שולחים?" className="border-border bg-background font-bold"><SelectValue placeholder="מה שולחים?" /></SelectTrigger>
      <SelectContent dir="rtl">{(templates ?? []).map(t => <SelectItem key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>{waTemplateLabel(t.name)}</SelectItem>)}</SelectContent>
    </Select>
    {selected && <div className="whitespace-pre-wrap rounded-md bg-muted/30 p-3 wa-message-content text-foreground" aria-label="תוכן התבנית שתישלח">{preview}</div>}
    {error && <p role="alert" className="text-sm text-destructive">לא ניתן לטעון תבניות מאושרות כרגע</p>}
  </div>;

  const pickRoot = (v: string) => {
      if (v === '__reset') {
        setRootMode(''); setShowValidation(false); setCreatorOpen(false); setDraftComposer(false); setVoiceOpen(false); setActiveAvailable(false);
        openRitaAction('close'); chooseMode('template'); onPropertyChange?.(null); onCallReadinessChange?.(null);
        return;
      }
      const mode = v as RootMode;
      setRootMode(mode); setShowValidation(false); setCreatorOpen(false);
      setDraftComposer(false);
      setVoiceOpen(false); setActiveAvailable(false); openRitaAction('close');
      if (mode === 'precall') { chooseMode('template'); setCallTopic(''); onCallReadinessChange?.(false); openRitaAction('call'); return; }
      if (mode === 'recorded' && account === 'personal' && onAttachAudio) { chooseMode('active'); setRootMode(mode); setDraftComposer(false); setVoiceOpen(true); onActiveBodyChange?.(''); onBodyChange?.(''); return; }
      if (mode === 'recorded') { chooseMode('template'); openRitaAction('ivr'); return; }
      if (mode === 'rita_chat') { chooseMode('active'); openRitaAction('chat'); return; }
      if (mode === 'free' || mode === 'deal_update' || mode === 'brand') { chooseMode('active'); setRootMode(mode); setDraftComposer(true); const starter = mode === 'deal_update' ? 'עדכון חם: ' : ''; onActiveBodyChange?.(starter); onBodyChange?.(starter); return; }
      if (mode === 'property') chooseMode('property');
      else if (mode === 'active') chooseMode('active');
      else chooseMode('template');
  };
  return <div className="space-y-3">
    {account === 'personal' ? <div role="group" aria-label="מה שולחים?" className={`grid grid-cols-2 gap-3 sm:grid-cols-3 ${showValidation && !rootMode ? 'rounded-xl outline outline-2 outline-destructive/50' : ''}`}>
      <WaFeatureTile feature="property" active={rootMode === 'property'} suffix={withCount(propertyCount.data)} onClick={() => pickRoot('property')} />
      <WaFeatureTile feature="recorded" active={rootMode === 'recorded'} onClick={() => pickRoot('recorded')} />
      <WaFeatureTile feature="free" active={rootMode === 'free'} onClick={() => pickRoot('free')} />
      <WaFeatureTile feature="deal_update" active={rootMode === 'deal_update'} onClick={() => pickRoot('deal_update')} />
      {destination !== 'status' && <WaFeatureTile feature="precall" active={rootMode === 'precall'} onClick={() => pickRoot('precall')} />}
      <WaFeatureTile feature="drafts" active={rootMode === 'drafts'} suffix={withCount(drafts.length)} onClick={() => pickRoot('drafts')} />
      <WaFeatureTile feature="sent" active={rootMode === 'sent'} suffix={withCount(sent.length)} onClick={() => pickRoot('sent')} />
    </div> : <Select dir="rtl" value={rootMode || undefined} onValueChange={pickRoot}>
      <SelectTrigger aria-label="מה שולחים?" className={`${fieldClass} ${showValidation && (!rootMode || (rootMode === 'active' && !activeAvailable) || (rootMode === 'property' && !property)) ? 'border-destructive/50' : 'border-border'}`}><SelectValue placeholder="מה שולחים?" /></SelectTrigger>
      <SelectContent dir="rtl" className={menuClass}>
        <SelectItem value="__reset">מה שולחים?</SelectItem>
        <SelectItem value="property"><span className="inline-flex items-center gap-2"><Building2 className={iconClass} />קידום נכס מהמאגר שלי{withCount(propertyCount.data)}</span></SelectItem>
        <><SelectItem value="templates"><span className="inline-flex items-center gap-2"><MessageSquareText className={iconClass} />הודעה ראשונית מתבנית</span></SelectItem>
        <SelectItem value="active"><span className="inline-flex items-center gap-2"><MessagesSquare className={iconClass} />הודעה לנמענים בשיחה פעילה</span></SelectItem></>
        {destination !== 'status' && <SelectItem value="precall"><span className="inline-flex items-center gap-2"><PhoneCall className={iconClass} />הזמנה בוואטסאפ לשיחת טלפון עם ריטה</span></SelectItem>}
        <SelectItem value="recorded"><span className="inline-flex items-center gap-2"><AudioLines className={iconClass} />הודעה מוקלטת</span></SelectItem>
        <SelectItem value="drafts"><span className="inline-flex items-center gap-2"><NotebookPen className={iconClass} />טיוטות{withCount(drafts.length)}</span></SelectItem>
        <SelectItem value="sent"><span className="inline-flex items-center gap-2"><Send className={iconClass} />הודעות שנשלחו{withCount(sent.length)}</span></SelectItem>
      </SelectContent>
    </Select>}


    {rootMode === 'precall' && <div className="space-y-3" aria-label="הכנת שיחת טלפון עם ריטה">
      <div className="space-y-2 rounded-md border border-border p-3">
        <p className="font-semibold">בקשת הסכמה לשיחה בוואטסאפ הרשמי</p>
        <Select dir="rtl" value={consentTemplate ? `${consentTemplate.name}|${consentTemplate.language}` : undefined} onValueChange={key => {
          const row = consentTemplates.find(t => `${t.name}|${t.language}` === key);
          if (!row) return;
          const params = templateVariableKeys(row.body_text).map(templateParamDefault);
          onChange({ name: row.name, language: row.language, body_params: params });
          onBodyChange?.(renderTemplateBody(row.body_text, params));
        }}>
          <SelectTrigger aria-label="בקשת הסכמה מאושרת" className="h-11 font-bold"><SelectValue placeholder="בחירת בקשת הסכמה מאושרת" /></SelectTrigger>
          <SelectContent dir="rtl">{consentTemplates.map(t => <SelectItem key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>בקשת הסכמה לשיחת טלפון</SelectItem>)}</SelectContent>
        </Select>
        {consentTemplate && templateVariableKeys(consentTemplate.body_text).map((key, index) => templateParamDefault(key) ? null : <Input key={key} className="wa-message-content" aria-label={`פרט בבקשת ההסכמה: ${key}`} placeholder={`פרט להשלמה: ${key}`} value={value?.body_params[index] ?? ''} onChange={event => {
          const params = [...(value?.body_params ?? [])]; params[index] = event.target.value;
          onChange({ name: consentTemplate.name, language: consentTemplate.language, body_params: params });
          onBodyChange?.(renderTemplateBody(consentTemplate.body_text, params));
        }} />)}
        {consentBody ? <p className="whitespace-pre-wrap wa-message-content" aria-label="בקשת ההסכמה שתישלח">{consentBody}</p> : <p className="text-sm text-muted-foreground">{consentTemplates.length ? 'יש לבחור את הודעת בקשת ההסכמה שתישלח לנמענים ללא שיחה פעילה של 24 שעות.' : 'עדיין אין בקשת הסכמה מאושרת. אפשר לבחור נוסח מוכן למטה ולהגיש אותו לאישור Meta.'}</p>}
        {account === 'official' && <div className="space-y-2 border-t border-border pt-2" aria-label="נוסחי הסכמה מוכנים">
          <p className="text-sm font-semibold">נוסחים מוכנים להגשה לאישור</p>
          {CONSENT_STARTERS.map(row => <button key={row.key} type="button" aria-pressed={consentDraft === row.body} onClick={() => setConsentDraft(row.body)} className={`block w-full rounded-md border p-2 text-right ${consentDraft === row.body ? 'border-primary bg-primary/5' : 'border-border'}`}><span className="block text-sm font-semibold">{row.title}</span><span className="block whitespace-pre-wrap wa-message-content">{row.body}</span></button>)}
          <Button type="button" variant="ghost" size="sm" className="gap-1" onClick={() => setConsentDraft('')}><FilePlus2 className="h-4 w-4" />נוסח חדש משלי</Button>
          {consentDraft !== null && <BrokerTemplateCreator key={consentDraft} initiallyOpen initialBody={consentDraft} />}
        </div>}
      </div>
      <div className="space-y-2 rounded-md border border-border p-3">
        <label htmlFor={`rita-call-topic-${account}`} className="font-semibold">נושא השיחה והתוכן לריטה</label>
        <Textarea id={`rita-call-topic-${account}`} value={callTopic} onChange={event => setCallTopic(event.target.value)} rows={5} maxLength={1000} className={`wa-message-content ${showValidation && !callTopic.trim() ? 'border-destructive/50' : ''}`} placeholder="למשל: לתאם ביקור בדירה, לברר את התקציב והאזור הרצוי ולענות על שאלות הלקוח." />
        <p className="text-sm text-muted-foreground">זהו ההקשר לשיחה לאחר הסכמה נפרדת של הנמען. שיחה פעילה בוואטסאפ אינה אישור לחייג, ושליחת בקשת ההסכמה אינה מתחילה שיחה.</p>
        <Button type="button" variant="outline" className="gap-2" disabled={!callTopic.trim() || demoBusy} onClick={() => setDemoConfirm(true)}>{demoBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <PhoneCall className="h-4 w-4" />}ריטה תתקשר אליי להדגמה</Button>
      </div>
      <AlertDialog open={demoConfirm} onOpenChange={setDemoConfirm}><AlertDialogContent dir="rtl"><AlertDialogHeader><AlertDialogTitle>שיחת הדגמה אליך</AlertDialogTitle><AlertDialogDescription>ריטה תחייג כעת למספר המאומת בפרופיל שלך, לפי נושא השיחה וההנחיות שכתבת. לא תתבצע שום שיחה או שליחה לנמענים.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter className="flex-row justify-between"><AlertDialogCancel className="mt-0">ביטול</AlertDialogCancel><AlertDialogAction onClick={() => { setDemoConfirm(false); void runDemoCall(); }}>אישור וחיוג</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    </div>}

    {rootMode === 'templates' && <Select dir="rtl" value={value ? `${value.name}|${value.language}` : undefined} onValueChange={v => {
      if (v === '__create') { chooseMode('template'); setCreatorOpen(true); return; }
      setCreatorOpen(false);
      const [name, language] = v.split('|');
      if (!name || !language) return;
      const t = templates?.find(x => x.name === name && x.language === language);
      chooseMode('template');
      onChange({ name, language, body_params: templateVariableKeys(t?.body_text ?? '').map(templateParamDefault) });
    }}>
      <SelectTrigger aria-label="בחירת תבנית" className={`${fieldClass} border-border`}><SelectValue placeholder="בחירת תבנית" /></SelectTrigger>
      <SelectContent dir="rtl" className={menuClass}>
        {approvedBuiltIns.map(({ item, approved }) => <SelectItem key={item.key} value={`${approved.name}|${approved.language}`}>{item.title}</SelectItem>)}
        {customTemplates.map(t => <SelectItem key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>{waTemplateLabel(t.name)}</SelectItem>)}
        {approvedBuiltIns.length + customTemplates.length === 0 && <div className="px-3 py-2 text-[15px] text-muted-foreground">אין עדיין תבניות מאושרות</div>}
        <SelectItem value="__create">+ יצירת תבנית חדשה</SelectItem>
      </SelectContent>
    </Select>}

    {rootMode === 'drafts' && <Select dir="rtl" onValueChange={v => { if (v === '__save_draft') { void saveDraft(); return; } if (v === '__new_draft') { chooseMode('active'); setRootMode('drafts'); setDraftComposer(true); onActiveBodyChange?.(''); onBodyChange?.(''); return; } pickDraft(v); }}>
      <SelectTrigger aria-label="בחירת טיוטה" className={`${fieldClass} border-border`}><SelectValue placeholder="בחירת טיוטה" /></SelectTrigger>
      <SelectContent dir="rtl" className={menuClass}>
        {drafts.map(row => <SelectItem key={row.id} value={row.id}>{row.name}</SelectItem>)}
        {drafts.length === 0 && <div className="px-3 py-2 text-[15px] text-muted-foreground">אין טיוטות שמורות</div>}
        {(activeBody.trim() || preview.trim()) && <SelectItem value="__save_draft">שמירת הטיוטה הנוכחית</SelectItem>}
        <SelectItem value="__new_draft"><span className="inline-flex items-center gap-2"><FilePlus2 className={iconClass} />+ יצירת טיוטה חדשה</span></SelectItem>
      </SelectContent>
    </Select>}

    {rootMode === 'sent' && <Select dir="rtl" disabled={sent.length === 0} onValueChange={v => { const row = sent.find(item => item.id === v); if (row) setOpened(row); }}>
      <SelectTrigger aria-label="בחירת הודעה שנשלחה" className={`${fieldClass} border-border disabled:pointer-events-none`}><SelectValue placeholder={sent.length === 0 ? 'עדיין לא נשלחו הודעות' : 'בחירת הודעה שנשלחה'} /></SelectTrigger>
      <SelectContent dir="rtl" className={menuClass}>
        {sent.map(row => <SelectItem key={row.id} value={row.id}>{row.name}</SelectItem>)}
        {sent.length === 0 && <div className="px-3 py-2 text-[15px] text-muted-foreground">אין עדיין הודעות שנשלחו</div>}
      </SelectContent>
    </Select>}

    {rootMode === 'recorded' && account === 'personal' && onAttachAudio && <div className="space-y-2"><p className="text-sm text-muted-foreground">הקליטו או צרפו קובץ אודיו. ההקלטה תישלח כקובץ קולי גם בלי טקסט.</p><CompactIvrStrip hideScript scriptValue="" onAudio={onAttachAudio} /></div>}
    {contentMode === 'property' && onPropertyChange && <CampaignMessagePropertyPicker value={property ?? null} onChange={pickInventoryProperty} />}
    {(contentMode === 'active' || (contentMode === 'property' && property)) && <div className="space-y-2">
      {rootMode === 'active' && <ActiveConversationRecipients account={account} value={activeRecipients} onChange={setActiveRecipients} onAvailabilityChange={setActiveAvailable} />}
      {canShowWaContentEditor(rootMode, activeAvailable, !!property) && <>
      <input ref={activeFilesRef} type="file" multiple className="sr-only" onChange={event => { const files = [...(event.target.files ?? [])]; if (files.length) setActiveFiles(rows => [...rows, ...files].slice(0, 10)); event.target.value = ''; }} />
      <div className="relative">
        <Textarea ref={messageRef} dir="rtl" rows={5} value={activeBody} onChange={event => { onActiveBodyChange?.(event.target.value); onBodyChange?.(event.target.value); }} placeholder="כתוב כאן את ההודעה שלך" aria-label="תוכן ההודעה" className="pb-12 wa-message-content" maxLength={account === 'personal' ? 4000 : 1000} />
        <div className="absolute bottom-2 right-2 flex items-center gap-1">
{account === 'personal' && rootMode === 'free' ? <Button type="button" variant="ghost" size="icon" className="wa-bare-icon h-8 w-8" aria-label="צירוף קובץ" title="צירוף קובץ" disabled={attachmentDisabled} onClick={onAttachFile}><Paperclip className="h-5 w-5" /></Button> : account !== 'personal' ? <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="צירוף קובץ" title="צירוף קובץ" onClick={() => { activeFilesRef.current?.removeAttribute('accept'); activeFilesRef.current?.click(); }}><Paperclip className="h-5 w-5" /></Button> : null}
          <Select value="" onValueChange={tag => { const start = messageRef.current?.selectionStart ?? activeBody.length; const end = messageRef.current?.selectionEnd ?? start; const body = activeBody.slice(0, start) + tag + activeBody.slice(end); onActiveBodyChange?.(body); onBodyChange?.(body); }}><SelectTrigger className="wa-tags-trigger h-8 w-8 border-0 bg-transparent p-0 shadow-none [&>svg:last-child]:hidden" aria-label="תגיות חכמות"><Tags className="h-5 w-5" /></SelectTrigger><SelectContent dir="rtl">{personalizationTagsFor('broker').map(tag => <SelectItem key={tag} value={tag}>{tag}</SelectItem>)}</SelectContent></Select>
          {!(account === 'personal' && rootMode === 'free') && <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="צירוף הודעה מוקלטת או קובץ אודיו" title="צירוף הודעה מוקלטת או קובץ אודיו" aria-pressed={voiceOpen} onClick={() => { if (contentMode === 'property') { activeFilesRef.current?.setAttribute('accept', 'audio/*'); activeFilesRef.current?.click(); } else setVoiceOpen(open => !open); }}><AudioLines className="h-5 w-5" /></Button>}
        </div>
      </div>
      {(draftComposer || activeFiles.length > 0) && <div className="flex flex-wrap items-center gap-2">
        {draftComposer && <Button type="button" variant="outline" data-primary-action="false" className="ms-auto h-10 gap-2 text-foreground" disabled={!activeBody.trim()} onClick={() => void saveDraft()}><Save className="h-4 w-4" />שמירת טיוטה</Button>}
        {activeFiles.length > 0 && <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{activeFiles.map(file => file.name).join(', ')}</span>}
        {activeFiles.length > 0 && <Button type="button" variant="ghost" size="icon" aria-label="הסרת הקבצים" onClick={() => setActiveFiles([])}><X className="h-4 w-4" /></Button>}
      </div>}
      {voiceOpen && <CompactIvrStrip hideScript scriptValue={activeBody} onAudio={file => { if (onAttachAudio) onAttachAudio(file); else setActiveFiles(rows => [...rows, file].slice(0, 10)); }} />}
      {showApprovedFallback && <div className="space-y-2 pt-1">
        <Select dir="rtl" value={value ? `${value.name}|${value.language}` : undefined} onValueChange={v => {
          const [name, language] = v.split('|');
          if (!name || !language) return;
          const template = templates?.find(row => row.name === name && row.language === language);
          onChange({ name, language, body_params: templateVariableKeys(template?.body_text ?? '').map(templateParamDefault) });
        }}>
          <SelectTrigger aria-label="תבנית לנמענים ללא שיחה פעילה" className="h-10 w-full bg-background text-[15px] font-semibold"><SelectValue placeholder="תבנית מאושרת לנמענים ללא שיחה פעילה" /></SelectTrigger>
          <SelectContent dir="rtl" className={menuClass}>
            {(templates ?? []).map(template => <SelectItem key={`${template.name}|${template.language}`} value={`${template.name}|${template.language}`}>{waTemplateLabel(template.name)}</SelectItem>)}
            {(templates ?? []).length === 0 && <div className="px-3 py-2 text-[15px] text-muted-foreground">אין תבניות מאושרות זמינות</div>}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">בשיחה פעילה תישלח ההודעה שכתבתם. לנמען ללא חלון של 24 שעות תישלח התבנית המאושרת שנבחרה.</p>
      </div>}
      </>}
      {account === 'official' && <p className="text-xs text-muted-foreground">הודעה חופשית בחשבון הרשמי מוגבלת לחלון שיחה פעיל של 24 שעות.</p>}
    </div>}

    {selected && contentMode !== 'active' && selectedKeys.length > 0 && <div className="space-y-2">{selectedKeys.map((key, i) => templateParamDefault(key) ? null : <div key={key} className="space-y-1"><Input className="wa-message-content bg-background border-border" value={value?.body_params[i] ?? ''} onChange={e => { const params = [...(value?.body_params ?? [])]; params[i] = e.target.value; onChange({ name: selected.name, language: selected.language, body_params: params }); }} aria-label={`פרט להשלמה: ${key}`} placeholder={`פרט להשלמה: ${key}`} /></div>)}</div>}
    {selected && rootMode !== 'precall' && <div className="whitespace-pre-wrap rounded-md bg-muted/30 p-3 wa-message-content text-foreground" aria-label="תוכן התבנית שתישלח">{preview}</div>}
    {error && <p role="alert" className="text-sm text-destructive">לא ניתן לטעון תבניות מאושרות כרגע</p>}
    {(officialHistory.isError || personalHistory.isError) && <p role="alert" className="text-sm text-destructive">לא ניתן לטעון את כל ההיסטוריה כרגע</p>}
    {campaignOnly && creatorOpen && <section aria-label="תבנית חדשה לאישור Meta" className="space-y-3"><BrokerTemplateCreator initiallyOpen /></section>}
    {!deleteConfirm && <Dialog open={!!opened} onOpenChange={open => { if (!open && !deleteBusy) { setOpened(null); setDeleteConfirm(false); } }}><DialogContent dir="rtl"><DialogHeader><DialogTitle>{opened?.name}</DialogTitle><DialogDescription>{opened?.status === 'sent' || opened?.status === 'completed' ? 'התקבלה לשליחה; אין בכך אישור מסירה' : opened?.status === 'failed' ? 'השליחה נכשלה או נעצרה לבדיקה' : 'בתור או בבדיקה'}</DialogDescription></DialogHeader><p className="whitespace-pre-wrap wa-message-content">{opened?.body}</p>{opened && (account === 'personal' ? canDeletePersonalSentStatus(opened.status) : canDeleteOfficialSentStatus(opened.status)) && <div className="flex justify-start border-t border-border pt-3"><Button type="button" variant="destructive" className="gap-2" onClick={() => setDeleteConfirm(true)}><Trash2 className="h-4 w-4" />מחיקה לצמיתות</Button></div>}</DialogContent></Dialog>}
    <AlertDialog open={deleteConfirm} onOpenChange={open => { if (!deleteBusy) setDeleteConfirm(open); }}><AlertDialogContent dir="rtl"><AlertDialogHeader><AlertDialogTitle>מחיקה לצמיתות מההיסטוריה</AlertDialogTitle><AlertDialogDescription>{opened?.ids.length === 1 ? 'הרשומה תוסר לצמיתות מהרשימה ומהמונה. אי אפשר לשחזר אותה.' : `${opened?.ids.length ?? 0} רשומות זהות שמיוצגות בפריט הזה יימחקו לצמיתות. אי אפשר לשחזר אותן.`}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter className="flex-row justify-between"><AlertDialogCancel className="mt-0" disabled={deleteBusy}>ביטול</AlertDialogCancel><AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" disabled={deleteBusy} onClick={event => { event.preventDefault(); void deleteOpened(); }}>{deleteBusy ? 'מוחק…' : 'מחיקה לצמיתות'}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
};

export default WaTemplatePicker;
