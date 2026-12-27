import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { WA_FEATURES, WaFeatureTile, WaFeatureIcon, type WaFeature } from '@/components/campaigns/waFeatureIcons';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AudioLines, Building2, Sparkles, NotebookPen, FilePlus2, Loader2, MessagesSquare, MessageSquareText, Mic, Paperclip, PhoneCall, Save, Send, Tags, Trash2, X } from 'lucide-react';
import { canShowWaContentEditor, canShowFollowupAfterChoice, rememberWaFreeMessage } from '@/lib/waComposerVisibility';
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
import { ChatEmojiPicker } from '@/components/chat/ChatEmojiPicker';
import { updateMessageField } from '@/components/chat/messageField';

export type WaTemplateSelection = { name: string; language: string; body_params: string[] };
type OfficialDraft = { id: string; name: string; body: string; template: WaTemplateSelection | null };
type HistoryRow = { id: string; ids: string[]; name: string; body: string; status: string };
type RootMode = '' | 'free' | 'property' | 'templates' | 'active' | 'drafts' | 'sent' | 'precall' | 'recorded' | 'rita_chat' | 'brand';

type Props = {
  optionSettings?: ReactNode;
  /** Small squares of the attached files, shown at the bottom left inside the content box. */
  attachments?: ReactNode;
  recordedContentReady?: boolean;
  officialRecipientsReady?: boolean;
  slideView?: 'choices' | 'details';
  onContentChoice?: (mode: string) => void;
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
export const WaTemplatePicker = ({ value, onChange, campaignOnly = false, audience, onBodyChange, property, onPropertyChange, account = 'official', activeConversation = false, onActiveConversationChange, activeBody = '', onActiveBodyChange, destination, onAttachFile, onAttachAudio, attachmentDisabled = false, onCallReadinessChange, localDraftKey, slideView, onContentChoice, officialRecipientsReady, optionSettings, attachments, recordedContentReady = false }: Props) => {
  const ownerId = useActiveWorkspaceOwnerId();
  const { user } = useAuth();
  const historyOwnerId = account === 'personal' ? user?.id : ownerId;
  const queryClient = useQueryClient();
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [contentMode, setContentMode] = useState<'template' | 'property' | 'active'>('template');
  const [opened, setOpened] = useState<HistoryRow | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const removeOfficial = useServerFn(deleteOfficialSentItems);
  const removePersonal = useServerFn(deletePersonalSentItems);
  const [rootMode, setRootMode] = useState<RootMode>('');
  const freeMessage = useRef('');
  useEffect(() => { freeMessage.current = rememberWaFreeMessage(rootMode, activeBody, freeMessage.current); }, [rootMode, activeBody]);
  const [draftComposer, setDraftComposer] = useState(false);
  useEffect(() => { if (destination === 'status' && (rootMode === 'precall' || rootMode === 'rita_chat' || rootMode === 'active')) { setRootMode(''); onCallReadinessChange?.(null); } }, [destination]);
  const [activeAvailable, setActiveAvailable] = useState(false);
  const [callTopic, setCallTopic] = useState('');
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
  const callReady = waCallPreparationReady(callTopic, !!consentTemplate && templateVariableKeys(consentTemplate.body_text).every((_, index) => !!value?.body_params[index]?.trim()), account);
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
    queryKey: ['personal-wa-drafts', historyOwnerId, user?.id],
    enabled: campaignOnly && account === 'personal' && !!historyOwnerId && !!user,
    staleTime: 60000,
    retry: false,
    queryFn: () => readPersonal({ data: { workspace: historyOwnerId ?? '' } }),
  });
  const storage = `toraff-official-wa-drafts:${user?.id}:${ownerId}`;

  useEffect(() => { if (activeConversation && !rootMode) { setContentMode('active'); setRootMode('active'); } }, [activeConversation]);
  useEffect(() => { if (selected && contentMode !== 'active') onBodyChange?.(preview); }, [selected, contentMode, preview, onBodyChange]);
  useEffect(() => {
    if (localDraftKey) return;
    freeMessage.current = '';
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
        if (typeof row['freeMessage'] === 'string') freeMessage.current = row['freeMessage'];
        const mode = row['rootMode'];
        if (typeof mode === 'string' && ['', 'free', 'property', 'templates', 'active', 'drafts', 'sent', 'precall', 'recorded', 'rita_chat'].includes(mode)) setRootMode(mode as RootMode);
        if (row['contentMode'] === 'template' || row['contentMode'] === 'property' || row['contentMode'] === 'active') setContentMode(row['contentMode']);
        setDraftComposer(row['draftComposer'] === true);
        if (typeof row['callTopic'] === 'string') setCallTopic(row['callTopic']);
      }
    } catch { /* optional local draft */ }
    setComposerReady(localDraftKey);
  }, [localDraftKey]);
  useEffect(() => {
    if (!localDraftKey || composerReady !== localDraftKey) return;
    try { localStorage.setItem(localDraftKey, JSON.stringify({ rootMode, contentMode, draftComposer, callTopic, freeMessage: freeMessage.current })); } catch { /* optional local draft */ }
  }, [localDraftKey, composerReady, rootMode, contentMode, draftComposer, callTopic, activeBody]);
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
    const body = picked ? campaignPropertyPromo(picked, destination ?? 'contact') : '';
    onActiveBodyChange?.(body); onBodyChange?.(body);
    onActiveConversationChange?.(!!picked);
  }, [onPropertyChange, onActiveBodyChange, onBodyChange, onActiveConversationChange, destination]);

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

  if (isLoading && !campaignOnly) return <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />טוען תבניות מאושרות...</div>;

  const drafts = account === 'personal' ? personalHistory.data?.drafts ?? [] : officialDrafts;
  const sent = (account === 'personal' ? personalHistory.data?.sent ?? [] : officialHistory.data ?? []).filter(row => ['completed', 'sent', 'delivered', 'read'].includes(row.status));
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
      freeMessage.current = rememberWaFreeMessage(rootMode, activeBody, freeMessage.current);
      if (v === 'create') { onContentChoice?.('templates'); setRootMode('templates'); chooseMode('template'); setCreatorOpen(true); return; }
      if (v === '__reset') {
        setRootMode(''); setShowValidation(false); setCreatorOpen(false); setDraftComposer(false); setVoiceOpen(false); setActiveAvailable(false);
        openRitaAction('close'); chooseMode('template'); onPropertyChange?.(null); onCallReadinessChange?.(null);
        return;
      }
      onContentChoice?.(v);
      const mode = v as RootMode;
      setRootMode(mode); setShowValidation(false); setCreatorOpen(false);
      setDraftComposer(false);
      setVoiceOpen(false); setActiveAvailable(false); openRitaAction('close');
      if (mode === 'precall') { chooseMode('template'); setCallTopic(''); onBodyChange?.(''); onActiveBodyChange?.(''); onCallReadinessChange?.(false); openRitaAction('call'); return; }
      if (mode === 'recorded' && account === 'personal' && onAttachAudio) { chooseMode('active'); setRootMode(mode); setDraftComposer(false); setVoiceOpen(true); onActiveBodyChange?.(''); onBodyChange?.(''); return; }
      if (mode === 'recorded') { chooseMode('template'); openRitaAction('ivr'); return; }
      if (mode === 'rita_chat') { chooseMode('active'); openRitaAction('chat'); return; }
      if (mode === 'sent') { chooseMode('active'); setRootMode('sent'); return; }
      if (mode === 'free' || mode === 'brand') { chooseMode('active'); setRootMode(mode); setDraftComposer(true); const starter = mode === 'free' ? freeMessage.current : ''; onActiveBodyChange?.(starter); onBodyChange?.(starter); return; }
      if (mode === 'property') chooseMode('property');
      else if (mode === 'active') chooseMode('active');
      else chooseMode('template');
  };
  return <div className="space-y-3">
    {slideView !== 'details' && <p className="text-center text-[17px] font-bold">מה שולחים?</p>}
    {slideView !== 'details' && <div role="group" aria-label="מה שולחים?" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {(account === 'official' ? (['templates', 'property', 'active', 'drafts', 'sent', 'create'] as const) : (['free', 'property', 'recorded', 'precall', 'drafts', 'sent'] as const)).filter(feature => destination !== 'status' || feature !== 'precall').map(feature => <WaFeatureTile key={feature} feature={feature} active={rootMode === feature} suffix={feature === 'property' ? withCount(propertyCount.data) : feature === 'drafts' ? withCount(drafts.length) : feature === 'sent' ? withCount(sent.length) : ''} onClick={() => pickRoot(feature)} />)}
    </div>}
    <div key={rootMode} className={`wa-slide-in space-y-3 ${slideView === 'choices' ? 'hidden' : ''}`}>
    {rootMode && rootMode in WA_FEATURES && !(rootMode === 'property' && contentMode === 'property' && onPropertyChange) && <h2 className="wa-step-title flex items-center justify-center gap-2 text-center text-lg font-bold text-foreground"><WaFeatureIcon feature={rootMode as WaFeature} />{WA_FEATURES[rootMode as WaFeature].label}</h2>}
    {!rootMode && slideView === 'details' && <div className="grid grid-cols-2 gap-3">{(account === 'official' ? (['templates', 'property', 'active', 'drafts', 'sent', 'create'] as const) : (['free', 'property', 'recorded', 'precall', 'drafts', 'sent'] as const)).filter(feature => destination !== 'status' || feature !== 'precall').map(feature => <WaFeatureTile key={feature} feature={feature} onClick={() => pickRoot(feature)} />)}</div>}

    {rootMode === 'precall' && <div className="space-y-3" aria-label="הכנת שיחת טלפון עם ריטה">
      {account === 'official' && <div className="space-y-2 rounded-md border border-border p-3">
        <p className="font-semibold">תבנית הזמנה לשיחה</p>
        <Select dir="rtl" value={consentTemplate ? `${consentTemplate.name}|${consentTemplate.language}` : undefined} onValueChange={key => {
          const row = consentTemplates.find(t => `${t.name}|${t.language}` === key);
          if (!row) return;
          const params = templateVariableKeys(row.body_text).map(templateParamDefault);
          onChange({ name: row.name, language: row.language, body_params: params });
          onBodyChange?.(renderTemplateBody(row.body_text, params));
        }}>
          <SelectTrigger aria-label="תבנית הזמנה לשיחה" className="h-11 font-bold"><SelectValue placeholder="בחירת תבנית הזמנה" /></SelectTrigger>
          <SelectContent dir="rtl">{consentTemplates.map(t => <SelectItem key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>הזמנה לשיחת טלפון</SelectItem>)}</SelectContent>
        </Select>
        {consentTemplate && templateVariableKeys(consentTemplate.body_text).map((key, index) => templateParamDefault(key) ? null : <Input key={key} className="wa-message-content" aria-label={`פרט בהזמנה: ${key}`} placeholder={`פרט להשלמה: ${key}`} value={value?.body_params[index] ?? ''} onChange={event => {
          const params = [...(value?.body_params ?? [])]; params[index] = event.target.value;
          onChange({ name: consentTemplate.name, language: consentTemplate.language, body_params: params });
          onBodyChange?.(renderTemplateBody(consentTemplate.body_text, params));
        }} />)}
        {consentBody ? <p className="whitespace-pre-wrap wa-message-content" aria-label="תוכן ההזמנה שתישלח">{consentBody}</p> : <p className="text-sm text-muted-foreground">{consentTemplates.length ? 'יש לבחור את תבנית ההזמנה שתישלח לנמענים.' : 'אין תבנית הזמנה זמינה כרגע.'}</p>}
      </div>}
      <div className="space-y-2 rounded-md border border-border p-3">
        <label htmlFor={`rita-call-topic-${account}`} className="font-semibold">נושא השיחה והתוכן לריטה</label>
        <Textarea id={`rita-call-topic-${account}`} value={callTopic} onChange={event => { setCallTopic(event.target.value); if (account === 'personal') { onBodyChange?.(event.target.value); onActiveBodyChange?.(event.target.value); } }} rows={4} maxLength={1000} className={`wa-message-content ${showValidation && !callTopic.trim() ? 'border-destructive/50' : ''}`} placeholder="למשל: לתאם ביקור בדירה, לברר את התקציב והאזור הרצוי ולענות על שאלות הלקוח." />
        <div className="flex justify-end"><Button type="button" variant={callTopic.trim() ? "success" : "secondary"} className={`h-10 gap-2 px-3 text-sm font-medium ${callTopic.trim() ? "!bg-success !text-success-foreground" : "!bg-muted !text-muted-foreground"}`} disabled={!callTopic.trim() || demoBusy} onClick={() => void runDemoCall()}>{demoBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <PhoneCall className="h-4 w-4" />}שיחת הדגמה</Button></div>
      </div>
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

    {rootMode === 'drafts' && <div aria-label="טיוטות שמורות" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {drafts.map(row => <Button key={row.id} type="button" variant="outline" className="h-auto min-h-24 whitespace-normal rounded-lg p-3 text-foreground" onClick={() => pickDraft(row.id)}>{row.name}</Button>)}
      <Button type="button" variant="ghost" className="h-auto min-h-24 flex-col gap-2 rounded-lg text-foreground" onClick={() => { chooseMode('active'); setRootMode('drafts'); setDraftComposer(true); onActiveBodyChange?.(''); onBodyChange?.(''); }}><FilePlus2 className="h-7 w-7" />יצירת טיוטה</Button>
    </div>}
    {rootMode === 'recorded' && account === 'personal' && onAttachAudio && <CompactIvrStrip onAudio={onAttachAudio} />}
    {contentMode === 'property' && onPropertyChange && <CampaignMessagePropertyPicker inline title={<h2 className="wa-step-title flex items-center justify-center gap-2 text-center text-lg font-bold text-foreground"><WaFeatureIcon feature="property" />{WA_FEATURES.property.label}</h2>} value={property ?? null} onChange={pickInventoryProperty} />}
    {(contentMode === 'active' || (contentMode === 'property' && property)) && <div className="space-y-2">
      {rootMode === 'active' && officialRecipientsReady === undefined && <ActiveConversationRecipients account={account} value={activeRecipients} onChange={setActiveRecipients} onAvailabilityChange={setActiveAvailable} />}
      {canShowWaContentEditor(rootMode, officialRecipientsReady ?? activeAvailable, !!property) && <>
      <input ref={activeFilesRef} type="file" multiple className="sr-only" onChange={event => { const files = [...(event.target.files ?? [])]; if (files.length) setActiveFiles(rows => [...rows, ...files].slice(0, 10)); event.target.value = ''; }} />
      <div className="wa-content-box relative mx-auto w-full min-w-0 max-w-full">
        {attachments && <div className="absolute bottom-2 left-2 z-10">{attachments}</div>}
        <Textarea emoji={false} ref={messageRef} dir="rtl" rows={account === 'personal' && rootMode === 'free' ? 4 : 5} value={activeBody} onChange={event => { onActiveBodyChange?.(event.target.value); onBodyChange?.(event.target.value); }} placeholder="כתוב כאן את ההודעה שלך" aria-label="תוכן ההודעה" className={`box-border min-w-0 max-w-full resize-y wa-message-content ${attachments ? 'pb-[72px]' : 'pb-12'}`} maxLength={account === 'personal' ? 4000 : 1000} />
        <div dir="rtl" className="wa-input-icons absolute bottom-2 right-2 flex items-center gap-1">
          <ChatEmojiPicker onSelect={emoji => { if (messageRef.current && !updateMessageField(messageRef.current, emoji)) toast.error('אין מספיק מקום בתיבה לאימוג׳י'); }} />
{account === 'personal' && rootMode === 'free' ? <Button type="button" variant="ghost" size="icon" className="wa-bare-icon h-8 w-8" aria-label="צירוף קובץ" title="צירוף קובץ" disabled={attachmentDisabled} onClick={onAttachFile}><Paperclip className="h-5 w-5 text-[#54656f]/55" /></Button> : account !== 'personal' && officialRecipientsReady === undefined ? <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="צירוף קובץ" title="צירוף קובץ" onClick={() => { activeFilesRef.current?.removeAttribute('accept'); activeFilesRef.current?.click(); }}><Paperclip className="h-5 w-5 text-[#54656f]/55" /></Button> : null}
          <Select value="" onValueChange={tag => { const start = messageRef.current?.selectionStart ?? activeBody.length; const end = messageRef.current?.selectionEnd ?? start; const body = activeBody.slice(0, start) + tag + activeBody.slice(end); onActiveBodyChange?.(body); onBodyChange?.(body); }}><SelectTrigger className="wa-tags-trigger wa-bare-icon h-8 w-8 rounded-none !border-0 !bg-transparent !bg-none p-0 !shadow-none focus-visible:!ring-0 focus-visible:!ring-offset-0 focus-visible:text-primary hover:!bg-transparent data-[state=open]:!bg-transparent [&>svg:last-child]:hidden" aria-label="תגיות חכמות"><Tags className="h-5 w-5" /></SelectTrigger><SelectContent dir="rtl">{personalizationTagsFor('broker').map(tag => <SelectItem key={tag} value={tag}>{tag}</SelectItem>)}</SelectContent></Select>
          {officialRecipientsReady === undefined && !(account === 'personal' && rootMode === 'free') && <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="צירוף הודעה מוקלטת או קובץ אודיו" title="צירוף הודעה מוקלטת או קובץ אודיו" aria-pressed={voiceOpen} onClick={() => { if (contentMode === 'property') { activeFilesRef.current?.setAttribute('accept', 'audio/*'); activeFilesRef.current?.click(); } else setVoiceOpen(open => !open); }}><AudioLines className="h-5 w-5" /></Button>}
        </div>
      </div>
      {((draftComposer && !(account === 'personal' && rootMode === 'free')) || activeFiles.length > 0) && <div className="flex flex-wrap items-center gap-2">
        {draftComposer && !(account === 'personal' && rootMode === 'free') && <Button type="button" variant="outline" data-primary-action="false" className="ms-auto h-10 gap-2 text-foreground" disabled={!activeBody.trim()} onClick={() => void saveDraft()}><Save className="h-4 w-4" />שמירת טיוטה</Button>}
        {activeFiles.length > 0 && <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{activeFiles.map(file => file.name).join(', ')}</span>}
        {activeFiles.length > 0 && <Button type="button" variant="ghost" size="icon" aria-label="הסרת הקבצים" onClick={() => setActiveFiles([])}><X className="h-4 w-4" /></Button>}
      </div>}
      {voiceOpen && rootMode !== 'recorded' && <CompactIvrStrip hideScript scriptValue={activeBody} onAudio={file => { if (onAttachAudio) onAttachAudio(file); else setActiveFiles(rows => [...rows, file].slice(0, 10)); }} />}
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

    {rootMode === 'sent' && <div aria-label="הודעות שנשלחו" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {sent.map(row => <Button key={row.id} type="button" variant="outline" className="h-auto min-h-24 flex-col items-start gap-2 whitespace-normal rounded-lg p-3 text-right text-foreground" onClick={() => { chooseMode('active'); setRootMode('sent'); onActiveBodyChange?.(row.body); onBodyChange?.(row.body); }}><span className="line-clamp-2 font-bold">{row.name}</span><span className="line-clamp-3 text-sm font-normal">{row.body}</span></Button>)}
      {sent.length === 0 && <Button type="button" variant="ghost" size="icon" className="h-24 w-full text-foreground" aria-label="יצירת הודעה" title="יצירת הודעה" onClick={() => pickRoot('free')}><MessageSquareText className="h-8 w-8" /></Button>}
    </div>}

    {selected && contentMode !== 'active' && selectedKeys.length > 0 && <div className="space-y-2">{selectedKeys.map((key, i) => templateParamDefault(key) ? null : <div key={key} className="space-y-1"><Input className="wa-message-content bg-background border-border" value={value?.body_params[i] ?? ''} onChange={e => { const params = [...(value?.body_params ?? [])]; params[i] = e.target.value; onChange({ name: selected.name, language: selected.language, body_params: params }); }} aria-label={`פרט להשלמה: ${key}`} placeholder={`פרט להשלמה: ${key}`} /></div>)}</div>}
    {selected && rootMode !== 'precall' && <div className="whitespace-pre-wrap rounded-md bg-muted/30 p-3 wa-message-content text-foreground" aria-label="תוכן התבנית שתישלח">{preview}</div>}
    {error && <p role="alert" className="text-sm text-destructive">לא ניתן לטעון תבניות מאושרות כרגע</p>}
    {campaignOnly && creatorOpen && <section aria-label="תבנית חדשה לאישור Meta" className="space-y-3"><BrokerTemplateCreator initiallyOpen /></section>}
    {canShowFollowupAfterChoice(rootMode, { property: !!property, template: !!selected, savedItem: !!selected || !!activeBody.trim(), activeRecipients: officialRecipientsReady ?? activeAvailable, content: rootMode === 'precall' ? callTopic : activeBody, recording: recordedContentReady }) && optionSettings}
    </div>
    {!deleteConfirm && <Dialog open={!!opened} onOpenChange={open => { if (!open && !deleteBusy) { setOpened(null); setDeleteConfirm(false); } }}><DialogContent dir="rtl"><DialogHeader><DialogTitle>{opened?.name}</DialogTitle><DialogDescription>{opened?.status === 'sent' || opened?.status === 'completed' ? 'התקבלה לשליחה; אין בכך אישור מסירה' : opened?.status === 'failed' ? 'השליחה נכשלה או נעצרה לבדיקה' : 'בתור או בבדיקה'}</DialogDescription></DialogHeader><p className="whitespace-pre-wrap wa-message-content">{opened?.body}</p>{opened && (account === 'personal' ? canDeletePersonalSentStatus(opened.status) : canDeleteOfficialSentStatus(opened.status)) && <div className="flex justify-start border-t border-border pt-3"><Button type="button" variant="destructive" className="gap-2" onClick={() => setDeleteConfirm(true)}><Trash2 className="h-4 w-4" />מחיקה לצמיתות</Button></div>}</DialogContent></Dialog>}
    <AlertDialog open={deleteConfirm} onOpenChange={open => { if (!deleteBusy) setDeleteConfirm(open); }}><AlertDialogContent dir="rtl"><AlertDialogHeader><AlertDialogTitle>מחיקה לצמיתות מההיסטוריה</AlertDialogTitle><AlertDialogDescription>{opened?.ids.length === 1 ? 'הרשומה תוסר לצמיתות מהרשימה ומהמונה. אי אפשר לשחזר אותה.' : `${opened?.ids.length ?? 0} רשומות זהות שמיוצגות בפריט הזה יימחקו לצמיתות. אי אפשר לשחזר אותן.`}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter className="flex-row justify-between"><AlertDialogCancel className="mt-0" disabled={deleteBusy}>ביטול</AlertDialogCancel><AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" disabled={deleteBusy} onClick={event => { event.preventDefault(); void deleteOpened(); }}>{deleteBusy ? 'מוחק…' : 'מחיקה לצמיתות'}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
};

export default WaTemplatePicker;
