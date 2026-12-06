import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2 } from 'lucide-react';
import { dedupeTemplates, rebrandTemplateText, templatesForAudience, waTemplateLabel, type WaTemplateAudience } from '@/lib/waTemplateCatalog';
import { useMetaWaTemplates, renderTemplateBody, templateVariableKeys, type MetaWaTemplate } from '@/hooks/useMetaWaTemplates';
import { templateParamDefault, propertyTemplateParam } from '@/lib/waTemplatePersonalization';
import type { CampaignMessageProperty } from '@/lib/campaignMessageProperty';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { BrokerTemplateCreator } from './BrokerTemplateCreator';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { WHATSAPP_INITIAL_TEMPLATES } from '@/lib/whatsappInitialTemplates';
import { CampaignMessagePropertyPicker } from '@/components/campaigns/CampaignMessagePropertyPicker';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { campaignNameFromContent } from '@/lib/whatsappCampaignOptions';
import { readPersonalWaDrafts, savePersonalWaDraft } from '@/lib/personalWhatsAppDrafts.functions';
import { toast } from 'sonner';

export type WaTemplateSelection = { name: string; language: string; body_params: string[] };
type OfficialDraft = { id: string; name: string; body: string; template: WaTemplateSelection | null };
type HistoryRow = { id: string; name: string; body: string; status: string };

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

  useEffect(() => { if (activeConversation) setContentMode('active'); }, [activeConversation]);
  useEffect(() => { if (selected) onBodyChange?.(preview); }, [selected, preview, onBodyChange]);
  useEffect(() => {
    onChange(null); onBodyChange?.(''); setContentMode('template'); setOfficialDrafts([]); setOpened(null); onActiveConversationChange?.(false);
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
  const selectValue = contentMode === 'property' ? '__property' : contentMode === 'active' ? '__active' : value ? `${value.name}|${value.language}` : '__templates';

  return <div className="space-y-3">
    <Select dir="rtl" value={selectValue} onValueChange={v => {
      if (v === '__create') { setCreatorOpen(true); return; }
      if (v === '__property' || v === '__templates' || v === '__active') { chooseMode(v === '__property' ? 'property' : v === '__active' ? 'active' : 'template'); return; }
      if (v === '__save_draft') { void saveDraft(); return; }
      if (v.startsWith('draft:')) {
        const id = v.slice(6);
        if (account === 'personal') {
          const draft = (personalHistory.data?.drafts ?? []).find(row => row.id === id);
          if (draft) { chooseMode('active'); onActiveBodyChange?.(draft.body); onBodyChange?.(draft.body); }
        } else {
          const draft = officialDrafts.find(row => row.id === id);
          if (draft?.template) { chooseMode('template'); onChange(draft.template); }
          else if (draft) { chooseMode('active'); onActiveBodyChange?.(draft.body); onBodyChange?.(draft.body); }
        }
        return;
      }
      if (v.startsWith('sent:')) { const row = sent.find(item => item.id === v.slice(5)); if (row) setOpened(row); return; }
      const [name, language] = v.split('|');
      if (!name || !language) return;
      const t = templates?.find(x => x.name === name && x.language === language);
      const keys = templateVariableKeys(t?.body_text ?? '');
      chooseMode('template');
      onChange({ name, language, body_params: keys.map(templateParamDefault) });
    }}>
      <SelectTrigger aria-label="מה שולחים?" className={`bg-background font-bold${campaignOnly ? ' border-0 px-0 text-[17px] shadow-none' : ' border-border'}`}><SelectValue placeholder="מה שולחים?" /></SelectTrigger>
      <SelectContent dir="rtl" className={campaignOnly ? '[&_[role=option]]:text-[17px] [&_[role=option][data-state=checked]]:font-bold' : '[&_[role=option][data-state=checked]]:font-bold'}>
        {campaignOnly && <>
          <SelectItem value="__property">קידום נכס מהמאגר שלי</SelectItem>
          <SelectItem value="__templates">תבנית להודעה ראשונית</SelectItem>
          <SelectGroup><SelectLabel>תבניות מובנות לקריאה בלבד</SelectLabel>{WHATSAPP_INITIAL_TEMPLATES.map(item => {
            const approved = templates?.find(row => row.name === item.key || row.name === `${item.key}_male` || row.name === `${item.key}_female`);
            return <SelectItem key={item.key} disabled={!approved} value={approved ? `${approved.name}|${approved.language}` : `__builtin_unavailable:${item.key}`}>{item.title}{!approved && ' · ממתין לאישור Meta'}</SelectItem>;
          })}</SelectGroup>
          {customTemplates.length > 0 && <SelectGroup><SelectLabel>תבניות אישיות מאושרות</SelectLabel>{customTemplates.map(t => <SelectItem key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>{waTemplateLabel(t.name)}</SelectItem>)}</SelectGroup>}
          <SelectSeparator />
          <SelectGroup><SelectLabel>טיוטות</SelectLabel>{drafts.map(row => <SelectItem key={row.id} value={`draft:${row.id}`}>{row.name}</SelectItem>)}{(activeBody.trim() || preview.trim()) && <SelectItem value="__save_draft">שמירת הטיוטה הנוכחית</SelectItem>}</SelectGroup>
          <SelectGroup><SelectLabel>הודעות שנשלחו</SelectLabel>{sent.map(row => <SelectItem key={row.id} value={`sent:${row.id}`}>{row.name}</SelectItem>)}</SelectGroup>
          <SelectSeparator />
          <SelectItem value="__active">שליחה לנמענים בשיחה פעילה</SelectItem>
          <SelectItem value="__create" className="font-bold">+ יצירת תבנית חדשה</SelectItem>
        </>}
        {!campaignOnly && (templates ?? []).map(t => <SelectItem key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>{waTemplateLabel(t.name)}</SelectItem>)}
      </SelectContent>
    </Select>

    {contentMode === 'property' && onPropertyChange && <CampaignMessagePropertyPicker value={property ?? null} onChange={onPropertyChange} />}
    {contentMode === 'active' && <div className="space-y-1"><Textarea dir="rtl" rows={5} value={activeBody} onChange={event => { onActiveBodyChange?.(event.target.value); onBodyChange?.(event.target.value); }} placeholder="כתבו הודעה חופשית" maxLength={account === 'personal' ? 4000 : 1000} /><p className="text-xs text-muted-foreground">{account === 'official' ? 'בחשבון הרשמי ההודעה תישלח רק לנמען עם חלון שיחה פעיל של 24 שעות; ללא חלון פעיל נדרשת תבנית מאושרת.' : 'ההודעה תישלח מהחיבור האישי שאומת, במסגרת המכסות והמרווחים השמורים.'}</p></div>}

    {selected && selectedKeys.length > 0 && <div className="space-y-2">{selectedKeys.map((key, i) => templateParamDefault(key) ? null : <div key={key} className="space-y-1"><Input className="bg-background border-border" value={value?.body_params[i] ?? ''} onChange={e => { const params = [...(value?.body_params ?? [])]; params[i] = e.target.value; onChange({ name: selected.name, language: selected.language, body_params: params }); }} aria-label={`פרט להשלמה: ${key}`} placeholder={`פרט להשלמה: ${key}`} /></div>)}</div>}
    {selected && <div className="whitespace-pre-wrap rounded-md bg-muted/30 p-3 text-sm text-foreground" aria-label="תוכן התבנית שתישלח">{preview}</div>}
    {error && <p role="alert" className="text-sm text-destructive">לא ניתן לטעון תבניות מאושרות כרגע</p>}
    {(officialHistory.isError || personalHistory.isError) && <p role="alert" className="text-sm text-destructive">לא ניתן לטעון את כל ההיסטוריה כרגע</p>}
    {campaignOnly && <Dialog open={creatorOpen} onOpenChange={setCreatorOpen}><DialogContent dir="rtl" className="max-h-[85dvh] overflow-y-auto"><DialogHeader><DialogTitle>תבנית חדשה לאישור Meta</DialogTitle></DialogHeader><BrokerTemplateCreator initiallyOpen /></DialogContent></Dialog>}
    <Dialog open={!!opened} onOpenChange={open => { if (!open) setOpened(null); }}><DialogContent dir="rtl"><DialogHeader><DialogTitle>{opened?.name}</DialogTitle><DialogDescription>{opened?.status === 'sent' || opened?.status === 'completed' ? 'התקבלה אצל הספק; אין בכך אישור מסירה' : opened?.status === 'failed' ? 'השליחה נכשלה או נעצרה לבדיקה' : 'בתור או בבדיקה'}</DialogDescription></DialogHeader><p className="whitespace-pre-wrap text-sm">{opened?.body}</p></DialogContent></Dialog>
  </div>;
};

export default WaTemplatePicker;
