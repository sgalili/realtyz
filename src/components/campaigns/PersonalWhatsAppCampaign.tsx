import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Send, FileSpreadsheet, Users, Pause, Play, Trash2, AlertTriangle, Clock, Check, Loader2, Paperclip, ImagePlus, X, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { getPersonalWaCampaign, getPersonalWaGroups, getPersonalWaContacts, launchPersonalWaCampaign, controlPersonalWaCampaign } from '@/lib/personalWhatsAppCampaign.functions';
import { PERSONAL_WA_LIMITS, personalWaContactId } from '@/lib/personalWhatsAppCampaignPolicy';
import { ScheduledCountdown } from './ScheduledCountdown';
import { PersonalWhatsAppSubscriptionCard, usePersonalWhatsAppSetup } from '@/components/profile/PersonalWhatsAppSubscriptionCard';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { CampaignServiceIcon } from './CampaignServiceIcon';
import { CampaignMessagePropertyPicker } from './CampaignMessagePropertyPicker';
import { DeliverySettings } from '@/components/DeliverySettings';
import { campaignMessagePropertyLabel, type CampaignMessageProperty } from '@/lib/campaignMessageProperty';
import { readPersonalWaDrafts, savePersonalWaDraft } from '@/lib/personalWhatsAppDrafts.functions';
import { acceptsWaMedia, emptyWhatsAppActions, WA_MEDIA_TYPES, type WaCampaignMedia } from '@/lib/whatsappCampaignOptions';
import { WhatsAppRitaActions } from './WhatsAppRitaActions';
import { supabase } from '@/integrations/supabase/client';
import { extractWhatsAppNumbers } from '@/lib/waTemplateCatalog';
import { personalWaRecipientKey, type PersonalWaEntryIntent } from '@/lib/personalWhatsAppEntryPolicy';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';

export function PersonalWhatsAppCampaign({ workspace, direct }: { workspace: string; direct: React.ReactNode }) {
  const [channel, setChannel] = useState('official');
  const [kind, setKind] = useState('contact');
  const [message, setMessage] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<'launch' | 'resume' | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [batch, setBatch] = useState<string | null>(null);
  const [contactSource, setContactSource] = useState<'whatsapp' | 'excel'>('whatsapp');
  const [excelContacts, setExcelContacts] = useState<{ id: string; name: string }[]>([]);
  const [filter, setFilter] = useState('');
  const [source, setSource] = useState('whatsapp');
  const [paste, setPaste] = useState('');
  const [campaignName, setCampaignName] = useState('');
  const [property, setProperty] = useState<CampaignMessageProperty | null>(null);
  const [actions, setActions] = useState({ ...emptyWhatsAppActions });
  const [media, setMedia] = useState<WaCampaignMedia | undefined>();
  const [uploading, setUploading] = useState(false);
  const [summary, setSummary] = useState<number | null>(null);
  const filesRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const readDrafts = useServerFn(readPersonalWaDrafts);
  const saveDraft = useServerFn(savePersonalWaDraft);
  const { user } = useAuth();
  const readQueue = useServerFn(getPersonalWaCampaign);
  const readGroups = useServerFn(getPersonalWaGroups);
  const readContacts = useServerFn(getPersonalWaContacts);
  const launch = useServerFn(launchPersonalWaCampaign);
  const control = useServerFn(controlPersonalWaCampaign);
  const client = useQueryClient();
  const key = ['personal-wa-campaign', workspace, user?.id];
  const queue = useQuery({ queryKey: key, queryFn: () => readQueue({ data: { workspace } }), enabled: channel === 'personal', refetchInterval: channel === 'personal' ? 10000 : false });
  const personalSetup = usePersonalWhatsAppSetup();
  const connected = personalSetup.data?.stage === 'connected';
  const instanceId = personalSetup.data?.instanceId;
  const groups = useQuery({ queryKey: personalWaRecipientKey('groups', workspace, user?.id, instanceId), queryFn: () => readGroups({ data: { workspace } }), enabled: channel === 'personal' && kind === 'group' && connected && !!instanceId, retry: false, staleTime: 60000 });
  const waContacts = useQuery({ queryKey: personalWaRecipientKey('contacts', workspace, user?.id, instanceId), queryFn: () => readContacts({ data: { workspace } }), enabled: channel === 'personal' && kind === 'contact' && source === 'whatsapp' && connected && !!instanceId, retry: false, staleTime: 60000 });
  useEffect(() => { setSelected([]); setBatch(null); }, [instanceId]);
  function openEntry(intent: Exclude<PersonalWaEntryIntent, 'personal'>) {
    setKind(intent);
    setSelected([]);
    setBatch(null);

  }
  const drafts = useQuery({ queryKey: ['personal-wa-drafts', workspace, user?.id], queryFn: () => readDrafts({ data: { workspace } }), enabled: channel === 'personal', staleTime: 60000, retry: false });
  const system = useQuery({ queryKey: ['personal-wa-system-contacts', workspace, user?.id], enabled: channel === 'personal' && source === 'system', staleTime: 60000, queryFn: async () => { const { data, error } = await supabase.from('leads').select('id,full_name,phone_number').eq('workspace_owner_id', workspace).order('created_at', { ascending: false }).limit(500); if (error) throw error; const seen = new Map<string, {id: string; name: string}>(); for (const lead of data ?? []) { const id = personalWaContactId(lead.phone_number); if (id && !seen.has(id)) seen.set(id, { id, name: lead.full_name || id }); } return [...seen.values()]; } });
  const pickProperty = useCallback((value: CampaignMessageProperty | null) => { setProperty(value); setBatch(null); setMessage(value ? `פרטים על הנכס: ${campaignMessagePropertyLabel(value)}\nאשמח לשתף פרטים נוספים ולתאם ביקור.` : ''); }, []);
  async function uploadMedia(file: File) {
    if (!user || !acceptsWaMedia(file.type, file.size, kind === 'status')) { toast.error('סוג הקובץ או הגודל אינם נתמכים. עד 25MB; בסטורי תמונה או וידאו בלבד.'); return; }
    setUploading(true);
    try { const extension = file.name.split('.').pop()?.toLowerCase(); if (!extension || !/^[a-z0-9]{1,8}$/.test(extension)) throw new Error('שם הקובץ אינו תקין'); const path = `${user.id}/${crypto.randomUUID()}.${extension}`; const { error } = await supabase.storage.from('personal-wa-media').upload(path, file, { contentType: file.type, upsert: false }); if (error) throw error; setMedia({ path, name: file.name.slice(0,200), mime: file.type as WaCampaignMedia['mime'], size: file.size }); setBatch(null); } catch { toast.error('העלאת הקובץ נכשלה'); } finally { setUploading(false); }
  }
  const contactList = source === 'system' ? system.data ?? [] : contactSource === 'excel' ? excelContacts : (waContacts.data ?? []);
  const shownContacts = contactList.filter(c => !filter.trim() || c.name.includes(filter.trim()) || c.id.includes(filter.replace(/\D/g, '') || '§')).slice(0, 300);
  async function loadExcel(file: File) {
    try {
      const XLSX = await import('xlsx');
      const book = XLSX.read(await file.arrayBuffer());
      const sheet = book.Sheets[book.SheetNames[0] ?? ''];
      const rows = sheet ? XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false }) : [];
      const seen = new Map<string, string>();
      for (const row of rows) {
        const cells = (Array.isArray(row) ? row : []).map(cell => String(cell ?? '').trim());
        const phoneIndex = cells.findIndex(cell => personalWaContactId(cell));
        if (phoneIndex < 0) continue;
        const id = personalWaContactId(cells[phoneIndex]);
        if (!id) continue;
        const name = cells.find((cell, i) => i !== phoneIndex && cell && !/^[\d\s+()-]+$/.test(cell)) ?? cells[phoneIndex] ?? id;
        if (!seen.has(id)) seen.set(id, name.slice(0, 200));
      }
      const list = [...seen].map(([id, name]) => ({ id, name }));
      setExcelContacts(list); setSelected([]); setBatch(null);
      if (list.length) toast.success(`נטענו ${list.length} אנשי קשר מהקובץ`); else toast.error('לא נמצאו בקובץ מספרי נייד ישראליים');
    } catch { toast.error('לא ניתן לקרוא את הקובץ. יש להעלות קובץ Excel או CSV'); }
  }
  const limits = queue.data?.limits ?? [];
  const paused = limits.some(limit => limit.paused);
  const jobs = queue.data?.jobs ?? [];
  const pending = jobs.filter(job => job.status === 'pending' || job.status === 'processing').sort((a, b) => a.scheduled.localeCompare(b.scheduled));
  const maxLength = kind === 'status' ? 500 : 4000;
  const openConfirmation = (action: 'launch' | 'resume') => { setAcknowledged(false); setConfirm(action); };
  async function setControl(action: 'pause' | 'resume' | 'cancel') {
    setBusy(true);
    try { await control({ data: { workspace, action, acknowledged } }); await client.invalidateQueries({ queryKey: key }); setConfirm(null); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'הפעולה נכשלה'); }
    finally { setBusy(false); }
  }
  async function submit() {
    if (!acknowledged || busy || (kind !== 'group' && kind !== 'status' && kind !== 'contact')) return;
    setBusy(true);
    const launchId = batch ?? crypto.randomUUID();
    setBatch(launchId);
    try {
      const targets = kind === 'status' ? [{ id: 'status', name: 'סטורי' }] : (kind === 'contact' ? contactList : (groups.data ?? [])).filter(target => selected.includes(target.id));
      await launch({ data: { workspace, batch: launchId, kind, targets, message, campaignName, acknowledged: true, ...(media ? { media } : {}) } });
      setSummary(targets.length); setMedia(undefined);
      setConfirm(null); setBatch(null); setMessage(''); setSelected([]);
      await client.invalidateQueries({ queryKey: key });
      toast.success('הקמפיין נוסף לתור המדורג');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'השליחה נעצרה. בדקו את החיבור ואת תור הוואטסאפ'); }
    finally { setBusy(false); }
  }
  return <section dir="rtl" className="whatsapp-campaign-glass mx-auto w-full max-w-3xl space-y-5">
    <Tabs value={channel} onValueChange={setChannel}>
      <TabsList className="grid h-auto w-full grid-cols-2 gap-2 bg-transparent p-0"><TabsTrigger value="official" className="personal-wa-source-button min-h-12 gap-2 text-base font-bold"><CampaignServiceIcon channel="whatsapp" /><span>וואטסאפ רשמי</span><span className="inline-flex items-center rounded border border-border px-1 text-xs">Meta ✓</span></TabsTrigger><TabsTrigger value="personal" className="personal-wa-source-button min-h-12 gap-2 text-base font-bold"><CampaignServiceIcon channel="whatsapp" />וואטסאפ אישי</TabsTrigger></TabsList>
      <TabsContent value="official">{direct}</TabsContent>
    </Tabs>
    {channel === 'personal' && <>
      <PersonalWhatsAppSubscriptionCard />
      <span className="block text-base font-bold">למי שולחים וואטסאפ</span>
      <Select value={source} onValueChange={value => { setSource(value); setSelected([]); setMedia(undefined); setBatch(null); setContactSource(value === 'excel' || value === 'paste' ? 'excel' : 'whatsapp'); openEntry(value === 'group' ? 'group' : value === 'status' ? 'status' : 'contact'); }}><SelectTrigger className="min-h-11 text-base font-bold" aria-label="למי שולחים וואטסאפ"><SelectValue placeholder="למי שולחים וואטסאפ" /></SelectTrigger><SelectContent dir="rtl"><SelectItem value="whatsapp">אנשי קשר</SelectItem><SelectItem value="group">קבוצות</SelectItem><SelectItem value="status">סטורי</SelectItem><SelectItem value="system">בחירה מהמערכת</SelectItem><SelectItem value="excel">העלאת רשימה</SelectItem><SelectItem value="paste">הדבקת מספרים</SelectItem></SelectContent></Select>
      {source === 'paste' && <div className="space-y-2"><Textarea aria-label="הדבקת מספרים" value={paste} onChange={event => setPaste(event.target.value)} placeholder="הדביקו מספרי וואטסאפ" /><Button variant="outline" onClick={() => { const list = extractWhatsAppNumbers(paste).map(phone => ({ id: `${phone}@c.us`, name: phone })); setExcelContacts(list); setSelected(list.slice(0, PERSONAL_WA_LIMITS.batch).map(row => row.id)); setBatch(null); }}>חילוץ מספרים</Button></div>}
      <CampaignMessagePropertyPicker value={property} onChange={pickProperty} />
      <Input value={campaignName} onChange={event => setCampaignName(event.target.value)} placeholder="שם הקמפיין" maxLength={100} />
      <div className="flex gap-2"><Select onValueChange={id => { const draft = drafts.data?.find(row => row.id === id); if (draft) { setCampaignName(draft.name); setMessage(draft.body); setBatch(null); } }}><SelectTrigger className="flex-1 font-bold"><SelectValue placeholder="הודעות שנשלחו וטיוטות שמורות" /></SelectTrigger><SelectContent dir="rtl">{drafts.data?.map(row => <SelectItem key={row.id} value={row.id}>{row.name}</SelectItem>)}</SelectContent></Select><Button variant="outline" size="icon" aria-label="שמירת טיוטה" title="שמירת טיוטה" disabled={!message.trim()} onClick={async () => { try { await saveDraft({ data: { workspace, name: campaignName.trim() || message.split('\n')[0]?.slice(0,100) || 'טיוטה', body: message } }); await client.invalidateQueries({queryKey:['personal-wa-drafts',workspace]}); toast.success('הטיוטה נשמרה'); } catch { toast.error('שמירת הטיוטה נכשלה'); } }}><Save className="h-4 w-4" /></Button></div>
      {drafts.isError && <p role="alert" className="text-destructive">לא ניתן לטעון הודעות שמורות כרגע</p>}
      {queue.isError && <p role="alert" className="text-destructive">{queue.error.message}</p>}
      {kind === 'group' && <div className="space-y-2">
        <p className="font-medium text-foreground">בחירת קבוצות · {selected.length}/{PERSONAL_WA_LIMITS.batch}</p>
        {connected && groups.isPending && <p role="status" className="flex gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />טוען קבוצות מהחיבור האישי…</p>}
        {groups.isError && <div role="alert" className="space-y-2 rounded-lg border border-destructive/30 p-3"><p className="text-destructive">הקבוצות אינן זמינות. יש לבדוק את החיבור האישי ואזהרות או שליחות ממתינות בוואטסאפ.</p></div>}
        {groups.data?.length === 0 && <p className="text-muted-foreground">אין קבוצות זמינות בחיבור האישי</p>}
        <div className="max-h-64 overflow-y-auto divide-y divide-border">
          {(groups.data ?? []).map(group => <label key={group.id} className="flex min-w-0 items-center gap-3 py-3">
            <Checkbox checked={selected.includes(group.id)} disabled={!selected.includes(group.id) && selected.length >= PERSONAL_WA_LIMITS.batch} onCheckedChange={checked => { setSelected(values => checked === true ? [...values, group.id] : values.filter(id => id !== group.id)); setBatch(null); }} />
            <span className="min-w-0 break-words text-foreground">{group.name}</span>
          </label>)}
        </div>
      </div>}
      {kind === 'contact' && <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2 bg-transparent">
          <Button type="button" variant="ghost" data-active={contactSource === 'whatsapp'} className="personal-wa-source-button min-h-12 gap-2 whitespace-nowrap px-2 text-base leading-tight text-foreground hover:bg-transparent hover:text-foreground data-[active=true]:font-bold sm:text-lg" onClick={() => { setSource('whatsapp'); setContactSource('whatsapp'); openEntry('contact'); }}><CampaignServiceIcon channel="whatsapp" className="h-5 w-5" />אנשי קשר</Button>
          <Button type="button" variant="ghost" data-active={contactSource === 'excel'} className="personal-wa-source-button min-h-12 gap-2 whitespace-normal px-2 text-base leading-tight text-foreground hover:bg-transparent hover:text-foreground data-[active=true]:font-bold" onClick={() => { setSource('excel'); setContactSource('excel'); setSelected([]); setBatch(null); }}><FileSpreadsheet className="h-5 w-5" />רשימה מקובץ Excel</Button>
        </div>
        {source === 'excel' && <label className="flex cursor-pointer flex-col items-center gap-1 rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground hover:bg-muted">
          <FileSpreadsheet className="h-6 w-6" /><span className="font-medium text-foreground">{excelContacts.length ? `${excelContacts.length} אנשי קשר נטענו · החלפת קובץ` : 'העלאת קובץ Excel או CSV'}</span><span>עמודה עם מספר נייד, ושם אם יש</span>
          <input type="file" accept=".xlsx,.xls,.csv" className="sr-only" onChange={event => { const file = event.target.files?.[0]; if (file) void loadExcel(file); event.target.value = ''; }} />
        </label>}
        {contactSource === 'whatsapp' && connected && waContacts.isPending && <p role="status" className="flex gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />טוען אנשי קשר מהוואטסאפ האישי…</p>}
        {contactSource === 'whatsapp' && waContacts.isError && <div role="alert" className="space-y-2 rounded-lg border border-destructive/30 p-3"><p className="text-destructive">אנשי הקשר אינם זמינים כרגע. יש לבדוק את החיבור האישי ולנסות שוב.</p></div>}
        {contactList.length > 0 && <>
          <div className="flex items-center gap-2"><input value={filter} onChange={event => setFilter(event.target.value)} placeholder="חיפוש לפי שם או מספר" className="h-10 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-base" /><span className="shrink-0 text-sm text-muted-foreground">{selected.length}/{PERSONAL_WA_LIMITS.batch}</span></div>
          <div className="max-h-64 overflow-y-auto divide-y divide-border">
            {shownContacts.map(contact => <label key={contact.id} className="flex min-w-0 items-center gap-3 py-3">
              <Checkbox checked={selected.includes(contact.id)} disabled={!selected.includes(contact.id) && selected.length >= PERSONAL_WA_LIMITS.batch} onCheckedChange={checked => { setSelected(values => checked === true ? [...values, contact.id] : values.filter(id => id !== contact.id)); setBatch(null); }} />
              <span className="min-w-0 flex-1 truncate text-foreground">{contact.name}</span><span dir="ltr" className="shrink-0 text-sm text-muted-foreground">{`0${contact.id.slice(3, 5)}-${contact.id.slice(5, -5)}`}</span>
            </label>)}
          </div>
          <p className="text-xs text-muted-foreground">עד {PERSONAL_WA_LIMITS.batch} נמענים בכל שליחה, בקצב מדורג.</p>
        </>}
      </div>}
      <label className="block space-y-2"><span className="font-bold text-foreground">{kind === 'status' ? 'תוכן הסטורי' : kind === 'contact' ? 'תוכן ההודעה לאנשי הקשר' : 'תוכן ההודעה לקבוצות'}</span><div className="relative"><Textarea value={message} maxLength={maxLength} onChange={event => { setMessage(event.target.value); setBatch(null); }} className="min-h-40 resize-y pb-14 text-base" /><div className="absolute bottom-2 right-2"><Popover><PopoverTrigger asChild><Button type="button" variant="ghost" size="icon" aria-label="צירוף קובץ" title="צירוף קובץ" disabled={uploading}><Paperclip className="h-5 w-5" /></Button></PopoverTrigger><PopoverContent dir="rtl" className="flex w-auto gap-2 p-2"><Button type="button" variant="outline" size="icon" aria-label="גלריה" title="גלריה" onClick={() => galleryRef.current?.click()}><ImagePlus /></Button><Button type="button" variant="outline" size="icon" aria-label="קובץ" title="קובץ" onClick={() => filesRef.current?.click()}><Paperclip /></Button></PopoverContent></Popover></div><span className="absolute bottom-3 left-3 text-xs text-muted-foreground" dir="ltr">{message.length}/{maxLength}</span></div></label>
      <input ref={filesRef} type="file" className="sr-only" accept={kind === 'status' ? 'image/jpeg,image/png,image/webp,video/mp4,video/3gpp' : WA_MEDIA_TYPES.join(',')} onChange={event => { const file = event.target.files?.[0]; if (file) void uploadMedia(file); event.target.value = ''; }} />
      <input ref={galleryRef} type="file" className="sr-only" accept="image/jpeg,image/png,image/webp,video/mp4" onChange={event => { const file = event.target.files?.[0]; if (file) void uploadMedia(file); event.target.value = ''; }} />
      {uploading && <p role="status" className="text-muted-foreground">מעלה קובץ…</p>}
      {media && <div className="flex items-center gap-2 text-sm"><Paperclip className="h-4 w-4" /><span className="min-w-0 flex-1 truncate">{media.name}</span><Button variant="ghost" size="icon" aria-label="הסרת קובץ" onClick={() => setMedia(undefined)}><X className="h-4 w-4" /></Button></div>}
      <DeliverySettings defaultCollapsed locked enabled={true} onEnabledChange={() => {}} dailyLimit={PERSONAL_WA_LIMITS.daily} onDailyLimitChange={() => {}} windowStart="09:00" onWindowStartChange={() => {}} windowEnd="20:00" onWindowEndChange={() => {}} delayMin={2} onDelayMinChange={() => {}} delayMax={5} onDelayMaxChange={() => {}} />
      <WhatsAppRitaActions value={actions} onChange={setActions} />
      <div className="flex justify-end">
        <Button onClick={() => openConfirmation('launch')} disabled={actions.call || actions.chat || actions.ivr || uploading || busy || paused || !message.trim() || message.length > maxLength || (kind !== 'status' && !selected.length) || !connected || queue.isError || queue.isPending} className="personal-wa-source-button gap-2 text-foreground"><Send className="h-4 w-4" />הוספה לתור</Button>
      </div>
    </>}

    {channel === 'personal' && jobs.length > 0 && <div className="space-y-3 border-t border-border pt-4">
      <div className="flex flex-wrap items-center gap-3"><h3 className="flex-1 font-semibold text-foreground">תור הוואטסאפ האישי · {pending.length} ממתינים</h3>
        <Button variant="outline" size="icon" aria-label={paused ? 'חידוש התור' : 'עצירת התור'} title={paused ? 'חידוש התור' : 'עצירת התור'} disabled={busy} onClick={() => paused ? openConfirmation('resume') : void setControl('pause')}>{paused ? <Play /> : <Pause />}</Button>
        <Button variant="outline" size="icon" aria-label="ביטול כל השליחות הממתינות" title="ביטול כל השליחות הממתינות" disabled={busy || !pending.length} onClick={() => void setControl('cancel')}><Trash2 /></Button>
      </div>
      {paused && <p role="alert" className="flex gap-2 text-destructive"><AlertTriangle className="h-5 w-5 shrink-0" />התור נעצר. בדקו אזהרות בטלפון ואת החיבור האישי לפני חידוש. שליחות לא ודאיות לא יישלחו מחדש.</p>}
      {!paused && pending[0] && <div role="status" className="flex flex-wrap items-center gap-2 text-muted-foreground"><Clock className="h-4 w-4" />השליחה הבאה: <ScheduledCountdown iso={pending[0].scheduled} /> · המועד עשוי להתעכב</div>}
      <p className="text-sm text-muted-foreground">{limits.reduce((sum, limit) => sum + limit.attempts, 0)} ניסיונות שליחה היום · {limits.reduce((sum, limit) => sum + limit.status_attempts, 0)} פרסומי סטורי</p>
      <div className="max-h-80 overflow-y-auto divide-y divide-border">{jobs.map(job => <div key={job.id} className="flex min-w-0 items-center gap-3 py-3 text-sm"><span className="min-w-0 flex-1 break-words text-foreground">{job.target}</span><div className="flex shrink-0 items-center gap-1 text-muted-foreground">{job.status === 'completed' ? <><Check className="h-4 w-4 text-success" />התקבל אצל הספק</> : job.status === 'failed' ? <span className="text-destructive">נעצר לבדיקה</span> : job.status === 'cancelled' ? 'בוטל' : job.status === 'processing' ? 'בודק/שולח' : <ScheduledCountdown iso={job.scheduled} />}</div></div>)}</div>
    </div>}

    <Dialog open={summary !== null} onOpenChange={open => { if (!open) setSummary(null); }}><DialogContent dir="rtl"><DialogHeader><DialogTitle>הקמפיין נוסף לתור</DialogTitle><DialogDescription>{summary} יעדים · הודעה חד־כיוונית</DialogDescription></DialogHeader><p className="leading-relaxed">ההודעות יישלחו מהמספר האישי בקצב של 2–5 דקות בין שליחות, בהתאם למכסה ולמצב החיבור. המועד הבא מופיע בתור. ריטה לא תתחיל שיחה או שיחת טלפון אוטומטית; לא נשלחת הקלטה. הוספה לתור אינה אישור מסירה.</p><DialogFooter><Button variant="outline" onClick={() => setSummary(null)}>סגירה</Button></DialogFooter></DialogContent></Dialog>
    <Dialog open={confirm !== null} onOpenChange={open => { if (!open && !busy) setConfirm(null); }}>
      <DialogContent dir="rtl" className="max-h-[85dvh] max-w-xl overflow-y-auto text-right"><DialogHeader className="text-right"><DialogTitle>אישור סיכון למספר הוואטסאפ האישי</DialogTitle><DialogDescription className="text-right">{confirm === 'resume' ? 'חידוש שליחות ממתינות' : kind === 'status' ? 'פרסום סטורי לכל אנשי הקשר בהתאם להגדרות WhatsApp' : kind === 'contact' ? `שליחה ל-${selected.length} אנשי קשר מהמספר האישי שלך` : `שליחה ל-${selected.length} קבוצות בחיבור האישי שלך`}</DialogDescription></DialogHeader>
        <p className="leading-relaxed text-foreground">אוטומציה בתדירות גבוהה, תוכן חוזר או הודעות לא רצויות דרך מספר אישי המחובר ל-Green API עלולים לגרום להגבלות זמניות או לחסימה קבועה של המספר. המכסות, המרווחים והעצירה האוטומטית אינם מבטיחים הגנה מחסימה.</p>
        <label className="flex items-start gap-3 text-foreground"><Checkbox checked={acknowledged} onCheckedChange={value => setAcknowledged(value === true)} /><span>קראתי והבנתי את הסיכון. התוכן רצוי ומותר בקבוצות שנבחרו, ואני מאשר/ת שימוש בחיבור האישי שלי.</span></label>
        <DialogFooter className="flex-row justify-between gap-3"><Button variant="outline" disabled={busy} onClick={() => setConfirm(null)}>ביטול</Button><Button disabled={!acknowledged || busy} onClick={() => confirm === 'resume' ? void setControl('resume') : void submit()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{confirm === 'resume' ? 'חידוש' : 'אישור והוספה לתור'}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </section>;
}