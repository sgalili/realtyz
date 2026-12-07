import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Mic, Paperclip, X } from 'lucide-react';
import { CompactIvrStrip } from '@/components/campaigns/CompactIvrStrip';
import { openRitaAction } from '@/lib/whatsappRitaActionEvents';
import { Button } from '@/components/ui/button';
import { ActiveConversationRecipients } from './ActiveConversationRecipients';
import { dedupeTemplates, rebrandTemplateText, templatesForAudience, waTemplateLabel, type WaTemplateAudience } from '@/lib/waTemplateCatalog';
import { useMetaWaTemplates, renderTemplateBody, templateVariableKeys, type MetaWaTemplate } from '@/hooks/useMetaWaTemplates';
import { templateParamDefault, propertyTemplateParam } from '@/lib/waTemplatePersonalization';
import type { CampaignMessageProperty } from '@/lib/campaignMessageProperty';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { BrokerTemplateCreator } from './BrokerTemplateCreator';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { approvedInitialTemplates } from '@/lib/whatsappInitialTemplates';
import { CampaignMessagePropertyPicker } from '@/components/campaigns/CampaignMessagePropertyPicker';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { campaignNameFromContent } from '@/lib/whatsappCampaignOptions';
import { readPersonalWaDrafts, savePersonalWaDraft } from '@/lib/personalWhatsAppDrafts.functions';
import { toast } from 'sonner';

export type WaTemplateSelection = { name: string; language: string; body_params: string[] };
type OfficialDraft = { id: string; name: string; body: string; template: WaTemplateSelection | null };
type HistoryRow = { id: string; name: string; body: string; status: string };
type RootMode = '' | 'property' | 'templates' | 'active' | 'drafts' | 'sent' | 'precall' | 'recorded' | 'rita_chat';

type Props = {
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
};

const SYSTEM_TEMPLATE = /(otp|verif|auth|code|login|reminder|tour|meeting|call|invitation_to_realestate_brokers|invite|wallet|payment|receipt|dispute|license|integration_test|hello_world|lead_alert|notification)/i;

/** One campaign content menu: property, immutable built-ins, drafts, history and active-session text. */
export const WaTemplatePicker = ({ value, onChange, campaignOnly = false, audience, onBodyChange, property, onPropertyChange, account = 'official', activeConversation = false, onActiveConversationChange, activeBody = '', onActiveBodyChange }: Props) => {
  const ownerId = useActiveWorkspaceOwnerId();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [contentMode, setContentMode] = useState<'template' | 'property' | 'active'>('template');
  const [opened, setOpened] = useState<HistoryRow | null>(null);
  const [rootMode, setRootMode] = useState<RootMode>('');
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
  const officialHistory = useQuery({
    queryKey: ['official-wa-message-history', ownerId, user?.id],
    enabled: campaignOnly && account === 'official' && !!ownerId && !!user,
    staleTime: 30000,
    queryFn: async (): Promise<HistoryRow[]> => {
      const { data, error } = await supabase.from('campaign_logs').select('id,campaign_name,message_body,status').eq('workspace_owner_id', ownerId ?? '').eq('channel', 'whatsapp').order('created_at', { ascending: false }).limit(100);
      if (error) throw error;
      const seen = new Set<string>();
      return (data ?? []).filter(row => { const key = `${row.campaign_name}|${row.message_body}`; if (seen.has(key)) return false; seen.add(key); return true; }).map(row => ({ id: row.id, name: row.campaign_name, body: row.message_body ?? '', status: row.status }));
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

  useEffect(() => { if (activeConversation) { setContentMode('active'); setRootMode(mode => mode || 'active'); } }, [activeConversation]);
  useEffect(() => { if (selected) onBodyChange?.(preview); }, [selected, preview, onBodyChange]);
  useEffect(() => {
    onChange(null); onBodyChange?.(''); setContentMode('template'); setRootMode(''); setActiveRecipients([]); setActiveFiles([]); setOfficialDrafts([]); setOpened(null); onActiveConversationChange?.(false);
    if (account === 'official') {
      try {
        const rows: unknown = JSON.parse(sessionStorage.getItem(storage) ?? '[]');
        if (Array.isArray(rows)) setOfficialDrafts(rows.filter((row): row is OfficialDraft => row && typeof row.id === 'string' && typeof row.name === 'string' && typeof row.body === 'string' && (row.template === null || (row.template && typeof row.template.name === 'string' && typeof row.template.language === 'string' && Array.isArray(row.template.body_params)))).slice(0, 50));
      } catch { /* private-mode storage is optional */ }
    }
  }, [ownerId]);
  useEffect(() => { if (!campaignOnly && !value && templates?.[0]) { const row = templates[0]; onChange({ name: row.name, language: row.language, body_params: templateVariableKeys(row.body_text).map(templateParamDefault) }); } }, [campaignOnly, templates, value, onChange]);
  useEffect(() => { if (templates && value && !selected) onChange(null); }, [templates, value, selected, onChange]);
  useEffect(() => {
    if (!value || !selected || property === undefined) return;
    const params = selectedKeys.map((key, index) => propertyTemplateParam(key, property) ?? value.body_params[index] ?? '');
    if (params.some((param, index) => param !== value.body_params[index])) onChange({ ...value, body_params: params });
  }, [property, selected, selectedKeys, value, onChange]);

  const [voiceOpen, setVoiceOpen] = useState(false);
  const propertyCount = useQuery({
    queryKey: ['wa-campaign-property-count', ownerId],
    enabled: campaignOnly && !!ownerId,
    queryFn: async () => {
      const { count, error } = await supabase.from('listings').select('id', { count: 'exact', head: true }).eq('workspace_owner_id', ownerId!);
      if (error) throw error;
      return count ?? 0;
    },
  });

  function chooseMode(mode: 'template' | 'property' | 'active') {
    setContentMode(mode);
    onActiveConversationChange?.(mode === 'active');
    onChange(null);
    if (mode !== 'active') onBodyChange?.('');
  }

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
      toast.success('הטיוטה נשמרה');
    } catch { toast.error('שמירת הטיוטה נכשלה'); }
  }

  if (isLoading) return <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />טוען תבניות מאושרות...</div>;

  const drafts = account === 'personal' ? personalHistory.data?.drafts ?? [] : officialDrafts;
  const sent = account === 'personal' ? personalHistory.data?.sent ?? [] : officialHistory.data ?? [];
  const customTemplates = (templates ?? []).filter(t => t.name.startsWith('toraff_campaign_') && !/_female$/.test(t.name)).filter(t => !/_male$/.test(t.name) || (templates ?? []).some(other => other.name === `${t.name.slice(0, -5)}_female` && other.language === t.language));

  const pickDraft = (id: string) => {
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

  if (!campaignOnly) return <div className="space-y-3">
    <Select dir="rtl" value={value ? `${value.name}|${value.language}` : undefined} onValueChange={v => { const [name, language] = v.split('|'); if (!name || !language) return; const t = templates?.find(x => x.name === name && x.language === language); onChange({ name, language, body_params: templateVariableKeys(t?.body_text ?? '').map(templateParamDefault) }); }}>
      <SelectTrigger aria-label="מה שולחים?" className="border-border bg-background font-bold"><SelectValue placeholder="מה שולחים?" /></SelectTrigger>
      <SelectContent dir="rtl">{(templates ?? []).map(t => <SelectItem key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>{waTemplateLabel(t.name)}</SelectItem>)}</SelectContent>
    </Select>
    {selected && <div className="whitespace-pre-wrap rounded-md bg-muted/30 p-3 text-sm text-foreground" aria-label="תוכן התבנית שתישלח">{preview}</div>}
    {error && <p role="alert" className="text-sm text-destructive">לא ניתן לטעון תבניות מאושרות כרגע</p>}
  </div>;

  return <div className="space-y-3">
    <Select dir="rtl" value={rootMode || undefined} onValueChange={v => {
      const mode = v as RootMode;
      setRootMode(mode);
      if (mode === 'precall') { chooseMode('active'); const body = 'שלום, כאן ריטה מ-TORAFF. אפשר להתקשר אליך לשיחה קצרה בטלפון? אפשר להשיב "כן" או "לא".'; onActiveBodyChange?.(body); onBodyChange?.(body); openRitaAction('call'); return; }
      if (mode === 'recorded') { chooseMode('template'); openRitaAction('ivr'); return; }
      if (mode === 'rita_chat') { chooseMode('template'); openRitaAction('chat'); return; }
      if (mode === 'property') chooseMode('property');
      else if (mode === 'active') chooseMode('active');
      else chooseMode('template');
    }}>
      <SelectTrigger aria-label="מה שולחים?" className={`${fieldClass} border-border`}><SelectValue placeholder="מה שולחים?" /></SelectTrigger>
      <SelectContent dir="rtl" className={menuClass}>
        <SelectItem value="property">קידום נכס מהמאגר שלי{withCount(propertyCount.data)}</SelectItem>
        <SelectItem value="templates">תבנית להודעה ראשונית</SelectItem>
        <SelectItem value="active">הודעה לנמענים בשיחה פעילה</SelectItem>
        <SelectItem value="precall">שיחת טלפון עם ריטה (בקשת הסכמה בוואטסאפ)</SelectItem>
        <SelectItem value="recorded">הודעה מוקלטת</SelectItem>
        <SelectItem value="rita_chat">שיחת וואטסאפ עם ריטה</SelectItem>
        <SelectItem value="drafts">טיוטות{withCount(drafts.length)}</SelectItem>
        <SelectItem value="sent">הודעות שנשלחו{withCount(sent.length)}</SelectItem>
      </SelectContent>
    </Select>

    {rootMode === 'templates' && <Select dir="rtl" value={value ? `${value.name}|${value.language}` : undefined} onValueChange={v => {
      if (v === '__create') { setCreatorOpen(true); return; }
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

    {rootMode === 'drafts' && <Select dir="rtl" onValueChange={v => { if (v === '__save_draft') { void saveDraft(); return; } if (v === '__new_draft') { chooseMode('active'); setRootMode('drafts'); onActiveBodyChange?.(''); return; } pickDraft(v); }}>
      <SelectTrigger aria-label="בחירת טיוטה" className={`${fieldClass} border-border`}><SelectValue placeholder="בחירת טיוטה" /></SelectTrigger>
      <SelectContent dir="rtl" className={menuClass}>
        {drafts.map(row => <SelectItem key={row.id} value={row.id}>{row.name}</SelectItem>)}
        {drafts.length === 0 && <div className="px-3 py-2 text-[15px] text-muted-foreground">אין טיוטות שמורות</div>}
        {(activeBody.trim() || preview.trim()) && <SelectItem value="__save_draft">שמירת הטיוטה הנוכחית</SelectItem>}
        <SelectItem value="__new_draft">+ יצירת טיוטה חדשה</SelectItem>
      </SelectContent>
    </Select>}

    {rootMode === 'sent' && <Select dir="rtl" onValueChange={v => { const row = sent.find(item => item.id === v); if (row) setOpened(row); }}>
      <SelectTrigger aria-label="בחירת הודעה שנשלחה" className={`${fieldClass} border-border`}><SelectValue placeholder="בחירת הודעה שנשלחה" /></SelectTrigger>
      <SelectContent dir="rtl" className={menuClass}>
        {sent.map(row => <SelectItem key={row.id} value={row.id}>{row.name}</SelectItem>)}
        {sent.length === 0 && <div className="px-3 py-2 text-[15px] text-muted-foreground">אין עדיין הודעות שנשלחו</div>}
      </SelectContent>
    </Select>}

    {contentMode === 'property' && onPropertyChange && <CampaignMessagePropertyPicker value={property ?? null} onChange={onPropertyChange} />}
    {contentMode === 'active' && <div className="space-y-2">
      <ActiveConversationRecipients account={account} value={activeRecipients} onChange={setActiveRecipients} />
      <Textarea dir="rtl" rows={5} value={activeBody} onChange={event => { onActiveBodyChange?.(event.target.value); onBodyChange?.(event.target.value); }} placeholder="כתבו הודעה חופשית" maxLength={account === 'personal' ? 4000 : 1000} />
      <div className="flex items-center gap-2">
        <input ref={activeFilesRef} type="file" multiple className="sr-only" onChange={event => { const files = [...(event.target.files ?? [])]; if (files.length) setActiveFiles(rows => [...rows, ...files].slice(0, 10)); event.target.value = ''; }} />
        <Button type="button" variant="outline" size="icon" className="h-10 w-10 shrink-0" aria-label="צירוף קבצים מכל סוג" title="צירוף קבצים מכל סוג" onClick={() => activeFilesRef.current?.click()}><Paperclip className="h-5 w-5" /></Button>
        <Button type="button" variant="outline" size="icon" className="h-10 w-10 shrink-0" aria-label="צירוף הודעה קולית" title="צירוף הודעה קולית" aria-pressed={voiceOpen} onClick={() => setVoiceOpen(open => !open)}><Mic className="h-5 w-5" /></Button>
        <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{activeFiles.length ? activeFiles.map(file => file.name).join(', ') : 'קבצים מכל סוג'}</span>
        {activeFiles.length > 0 && <Button type="button" variant="ghost" size="icon" aria-label="הסרת הקבצים" onClick={() => setActiveFiles([])}><X className="h-4 w-4" /></Button>}
      </div>
      {voiceOpen && <CompactIvrStrip onAudio={file => { setActiveFiles(rows => [...rows, file].slice(0, 10)); }} />}
      <p className="text-xs text-muted-foreground">{account === 'official' ? 'בחשבון הרשמי ההודעה תישלח רק לנמען עם חלון שיחה פעיל של 24 שעות; ללא חלון פעיל נדרשת תבנית מאושרת.' : 'ההודעה תישלח מהחיבור האישי שאומת, במסגרת המכסות והמרווחים השמורים.'}</p>
    </div>}

    {selected && selectedKeys.length > 0 && <div className="space-y-2">{selectedKeys.map((key, i) => templateParamDefault(key) ? null : <div key={key} className="space-y-1"><Input className="bg-background border-border" value={value?.body_params[i] ?? ''} onChange={e => { const params = [...(value?.body_params ?? [])]; params[i] = e.target.value; onChange({ name: selected.name, language: selected.language, body_params: params }); }} aria-label={`פרט להשלמה: ${key}`} placeholder={`פרט להשלמה: ${key}`} /></div>)}</div>}
    {selected && <div className="whitespace-pre-wrap rounded-md bg-muted/30 p-3 text-sm text-foreground" aria-label="תוכן התבנית שתישלח">{preview}</div>}
    {error && <p role="alert" className="text-sm text-destructive">לא ניתן לטעון תבניות מאושרות כרגע</p>}
    {(officialHistory.isError || personalHistory.isError) && <p role="alert" className="text-sm text-destructive">לא ניתן לטעון את כל ההיסטוריה כרגע</p>}
    {campaignOnly && <Dialog open={creatorOpen} onOpenChange={setCreatorOpen}><DialogContent dir="rtl" className="max-h-[85dvh] overflow-y-auto"><DialogHeader><DialogTitle>תבנית חדשה לאישור Meta</DialogTitle></DialogHeader><BrokerTemplateCreator initiallyOpen /></DialogContent></Dialog>}
    <Dialog open={!!opened} onOpenChange={open => { if (!open) setOpened(null); }}><DialogContent dir="rtl"><DialogHeader><DialogTitle>{opened?.name}</DialogTitle><DialogDescription>{opened?.status === 'sent' || opened?.status === 'completed' ? 'התקבלה אצל הספק; אין בכך אישור מסירה' : opened?.status === 'failed' ? 'השליחה נכשלה או נעצרה לבדיקה' : 'בתור או בבדיקה'}</DialogDescription></DialogHeader><p className="whitespace-pre-wrap text-sm">{opened?.body}</p></DialogContent></Dialog>
  </div>;
};

export default WaTemplatePicker;
