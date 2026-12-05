import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Send, RefreshCw, FileSpreadsheet, Users, Pause, Play, Trash2, AlertTriangle, Clock, Check, Loader2, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { getPersonalWaCampaign, getPersonalWaGroups, getPersonalWaContacts, launchPersonalWaCampaign, controlPersonalWaCampaign } from '@/lib/personalWhatsAppCampaign.functions';
import { PERSONAL_WA_LIMITS, personalWaContactId } from '@/lib/personalWhatsAppCampaignPolicy';
import { ScheduledCountdown } from './ScheduledCountdown';
import { PersonalWhatsAppSubscriptionCard, usePersonalWhatsAppSetup } from '@/components/profile/PersonalWhatsAppSubscriptionCard';
import { PersonalWhatsAppConnectionDialog } from '@/components/profile/PersonalWhatsAppGate';
import { personalWaEntryAction, personalWaRecipientKey, type PersonalWaEntryIntent } from '@/lib/personalWhatsAppEntryPolicy';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';

export function PersonalWhatsAppCampaign({ workspace, direct }: { workspace: string; direct: React.ReactNode }) {
  const [kind, setKind] = useState('direct');
  const [message, setMessage] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<'launch' | 'resume' | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [batch, setBatch] = useState<string | null>(null);
  const [contactSource, setContactSource] = useState<'whatsapp' | 'excel'>('whatsapp');
  const [excelContacts, setExcelContacts] = useState<{ id: string; name: string }[]>([]);
  const [filter, setFilter] = useState('');
  const [setupOpen, setSetupOpen] = useState(false);
  const { user } = useAuth();
  const readQueue = useServerFn(getPersonalWaCampaign);
  const readGroups = useServerFn(getPersonalWaGroups);
  const readContacts = useServerFn(getPersonalWaContacts);
  const launch = useServerFn(launchPersonalWaCampaign);
  const control = useServerFn(controlPersonalWaCampaign);
  const client = useQueryClient();
  const key = ['personal-wa-campaign', workspace];
  const queue = useQuery({ queryKey: key, queryFn: () => readQueue({ data: { workspace } }), refetchInterval: 10000 });
  const personalSetup = usePersonalWhatsAppSetup();
  const connected = personalSetup.data?.stage === 'connected';
  const instanceId = personalSetup.data?.instanceId;
  const groups = useQuery({ queryKey: personalWaRecipientKey('groups', workspace, user?.id, instanceId), queryFn: () => readGroups({ data: { workspace } }), enabled: kind === 'group' && connected && !!instanceId, retry: false, staleTime: 60000 });
  const waContacts = useQuery({ queryKey: personalWaRecipientKey('contacts', workspace, user?.id, instanceId), queryFn: () => readContacts({ data: { workspace } }), enabled: kind === 'contact' && contactSource === 'whatsapp' && connected && !!instanceId, retry: false, staleTime: 60000 });
  useEffect(() => { setSelected([]); setBatch(null); }, [instanceId]);
  function openEntry(intent: Exclude<PersonalWaEntryIntent, 'personal'>) {
    setKind(intent);
    setSelected([]);
    setBatch(null);
    setSetupOpen(personalWaEntryAction(personalSetup.data?.stage, intent).openSetup);
  }
  const contactList = contactSource === 'excel' ? excelContacts : (waContacts.data ?? []);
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
      await launch({ data: { workspace, batch: launchId, kind, targets, message, acknowledged: true } });
      setConfirm(null); setBatch(null); setMessage(''); setSelected([]);
      await client.invalidateQueries({ queryKey: key });
      toast.success('הקמפיין נוסף לתור המדורג');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'השליחה נעצרה. בדקו את החיבור ואת תור הוואטסאפ'); }
    finally { setBusy(false); }
  }
  return <section dir="rtl" className="mx-auto w-full max-w-3xl space-y-5">
    <Tabs value={kind} onValueChange={value => {
      setKind(value); setSelected([]); setBatch(null);
      if (value !== 'direct') setSetupOpen(personalWaEntryAction(personalSetup.data?.stage, value as Exclude<PersonalWaEntryIntent, 'personal'>).openSetup);
    }}>
      <TabsList className="grid w-full grid-cols-4"><TabsTrigger value="direct">הודעות רשמיות</TabsTrigger><TabsTrigger value="contact">אנשי קשר</TabsTrigger><TabsTrigger value="group">קבוצות</TabsTrigger><TabsTrigger value="status">סטורי</TabsTrigger></TabsList>
      <TabsContent value="direct">{direct}</TabsContent>
    </Tabs>
    {kind !== 'direct' && <>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <Button type="button" variant="ghost" className="min-w-0 flex-1 justify-start gap-2 px-0 text-lg font-semibold" onClick={() => setSetupOpen(true)}><MessageCircle className="h-5 w-5 shrink-0" />הוואטסאפ האישי שלי</Button>
        <Button variant="ghost" size="icon" aria-label="רענון החיבור והתור" title="רענון החיבור והתור" onClick={() => { void personalSetup.refetch(); if (kind === 'group') void groups.refetch(); if (kind === 'contact') void waContacts.refetch(); void queue.refetch(); }}><RefreshCw className={groups.isFetching ? 'animate-spin motion-reduce:animate-none' : ''} /></Button>
      </div>
      <div className="space-y-2">
        <PersonalWhatsAppSubscriptionCard />
      </div>
      {queue.isError && <p role="alert" className="text-destructive">{queue.error.message}</p>}
      {kind === 'group' && <div className="space-y-2">
        <p className="font-medium text-foreground">בחירת קבוצות · {selected.length}/{PERSONAL_WA_LIMITS.batch}</p>
        {connected && groups.isPending && <p role="status" className="flex gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />טוען קבוצות מהחיבור האישי…</p>}
        {groups.isError && <div role="alert" className="space-y-2 rounded-lg border border-destructive/30 p-3"><p className="text-destructive">הקבוצות אינן זמינות. יש לבדוק את החיבור האישי ואזהרות או שליחות ממתינות בוואטסאפ.</p><Button variant="outline" size="sm" onClick={() => setSetupOpen(true)}>פתיחת החיבור האישי</Button></div>}
        {groups.data?.length === 0 && <p className="text-muted-foreground">אין קבוצות זמינות בחיבור האישי</p>}
        <div className="max-h-64 overflow-y-auto divide-y divide-border">
          {(groups.data ?? []).map(group => <label key={group.id} className="flex min-w-0 items-center gap-3 py-3">
            <Checkbox checked={selected.includes(group.id)} disabled={!selected.includes(group.id) && selected.length >= PERSONAL_WA_LIMITS.batch} onCheckedChange={checked => { setSelected(values => checked === true ? [...values, group.id] : values.filter(id => id !== group.id)); setBatch(null); }} />
            <span className="min-w-0 break-words text-foreground">{group.name}</span>
          </label>)}
        </div>
      </div>}
      {kind === 'contact' && <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant={contactSource === 'whatsapp' ? 'default' : 'outline'} className="gap-2" onClick={() => { setContactSource('whatsapp'); openEntry('contact'); }}><Users className="h-4 w-4" />אנשי הקשר בוואטסאפ שלי</Button>
          <Button type="button" variant={contactSource === 'excel' ? 'default' : 'outline'} className="gap-2" onClick={() => { setContactSource('excel'); setSelected([]); setBatch(null); }}><FileSpreadsheet className="h-4 w-4" />רשימה מקובץ Excel</Button>
        </div>
        {contactSource === 'excel' && <label className="flex cursor-pointer flex-col items-center gap-1 rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground hover:bg-muted">
          <FileSpreadsheet className="h-6 w-6" /><span className="font-medium text-foreground">{excelContacts.length ? `${excelContacts.length} אנשי קשר נטענו · החלפת קובץ` : 'העלאת קובץ Excel או CSV'}</span><span>עמודה עם מספר נייד, ושם אם יש</span>
          <input type="file" accept=".xlsx,.xls,.csv" className="sr-only" onChange={event => { const file = event.target.files?.[0]; if (file) void loadExcel(file); event.target.value = ''; }} />
        </label>}
        {contactSource === 'whatsapp' && connected && waContacts.isPending && <p role="status" className="flex gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />טוען אנשי קשר מהוואטסאפ האישי…</p>}
        {contactSource === 'whatsapp' && waContacts.isError && <div role="alert" className="space-y-2 rounded-lg border border-destructive/30 p-3"><p className="text-destructive">אנשי הקשר אינם זמינים כרגע. יש לבדוק את החיבור האישי ולנסות שוב.</p><Button variant="outline" size="sm" onClick={() => setSetupOpen(true)}>פתיחת החיבור האישי</Button></div>}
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
      <label className="block space-y-2"><span className="font-medium text-foreground">{kind === 'status' ? 'תוכן הסטורי' : kind === 'contact' ? 'תוכן ההודעה לאנשי הקשר' : 'תוכן ההודעה לקבוצות'}</span><Textarea value={message} maxLength={maxLength} onChange={event => { setMessage(event.target.value); setBatch(null); }} className="min-h-40 resize-y text-base" /><span className="block text-sm text-muted-foreground">{message.length}/{maxLength}</span></label>
      <div className="flex justify-end">
        <Button onClick={() => openConfirmation('launch')} disabled={busy || paused || !message.trim() || message.length > maxLength || (kind !== 'status' && !selected.length) || !connected || queue.isError || queue.isPending} className="gap-2"><Send className="h-4 w-4" />הוספה לתור</Button>
      </div>
    </>}
    {jobs.length > 0 && <div className="space-y-3 border-t border-border pt-4">
      <div className="flex flex-wrap items-center gap-3"><h3 className="flex-1 font-semibold text-foreground">תור הוואטסאפ האישי · {pending.length} ממתינים</h3>
        <Button variant="outline" size="icon" aria-label={paused ? 'חידוש התור' : 'עצירת התור'} title={paused ? 'חידוש התור' : 'עצירת התור'} disabled={busy} onClick={() => paused ? openConfirmation('resume') : void setControl('pause')}>{paused ? <Play /> : <Pause />}</Button>
        <Button variant="outline" size="icon" aria-label="ביטול כל השליחות הממתינות" title="ביטול כל השליחות הממתינות" disabled={busy || !pending.length} onClick={() => void setControl('cancel')}><Trash2 /></Button>
      </div>
      {paused && <p role="alert" className="flex gap-2 text-destructive"><AlertTriangle className="h-5 w-5 shrink-0" />התור נעצר. בדקו אזהרות בטלפון ואת החיבור האישי לפני חידוש. שליחות לא ודאיות לא יישלחו מחדש.</p>}
      {!paused && pending[0] && <div role="status" className="flex flex-wrap items-center gap-2 text-muted-foreground"><Clock className="h-4 w-4" />השליחה הבאה: <ScheduledCountdown iso={pending[0].scheduled} /> · המועד עשוי להתעכב</div>}
      <p className="text-sm text-muted-foreground">{limits.reduce((sum, limit) => sum + limit.attempts, 0)} ניסיונות שליחה היום · {limits.reduce((sum, limit) => sum + limit.status_attempts, 0)} פרסומי סטורי</p>
      <div className="max-h-80 overflow-y-auto divide-y divide-border">{jobs.map(job => <div key={job.id} className="flex min-w-0 items-center gap-3 py-3 text-sm"><span className="min-w-0 flex-1 break-words text-foreground">{job.target}</span><div className="flex shrink-0 items-center gap-1 text-muted-foreground">{job.status === 'completed' ? <><Check className="h-4 w-4 text-success" />התקבל אצל הספק</> : job.status === 'failed' ? <span className="text-destructive">נעצר לבדיקה</span> : job.status === 'cancelled' ? 'בוטל' : job.status === 'processing' ? 'בודק/שולח' : <ScheduledCountdown iso={job.scheduled} />}</div></div>)}</div>
    </div>}
    <PersonalWhatsAppConnectionDialog source={kind === 'group' ? 'קבוצות' : kind === 'status' ? 'סטורי' : 'אנשי הקשר בוואטסאפ שלי'} open={setupOpen} onOpenChange={setSetupOpen} onConnected={() => { setSelected([]); setBatch(null); }} />
    <Dialog open={confirm !== null} onOpenChange={open => { if (!open && !busy) setConfirm(null); }}>
      <DialogContent dir="rtl" className="max-h-[85dvh] max-w-xl overflow-y-auto text-right"><DialogHeader className="text-right"><DialogTitle>אישור סיכון למספר הוואטסאפ האישי</DialogTitle><DialogDescription className="text-right">{confirm === 'resume' ? 'חידוש שליחות ממתינות' : kind === 'status' ? 'פרסום סטורי לכל אנשי הקשר בהתאם להגדרות WhatsApp' : kind === 'contact' ? `שליחה ל-${selected.length} אנשי קשר מהמספר האישי שלך` : `שליחה ל-${selected.length} קבוצות בחיבור האישי שלך`}</DialogDescription></DialogHeader>
        <p className="leading-relaxed text-foreground">אוטומציה בתדירות גבוהה, תוכן חוזר או הודעות לא רצויות דרך מספר אישי המחובר ל-Green API עלולים לגרום להגבלות זמניות או לחסימה קבועה של המספר. המכסות, המרווחים והעצירה האוטומטית אינם מבטיחים הגנה מחסימה.</p>
        <label className="flex items-start gap-3 text-foreground"><Checkbox checked={acknowledged} onCheckedChange={value => setAcknowledged(value === true)} /><span>קראתי והבנתי את הסיכון. התוכן רצוי ומותר בקבוצות שנבחרו, ואני מאשר/ת שימוש בחיבור האישי שלי.</span></label>
        <DialogFooter className="flex-row justify-between gap-3"><Button variant="outline" disabled={busy} onClick={() => setConfirm(null)}>ביטול</Button><Button disabled={!acknowledged || busy} onClick={() => confirm === 'resume' ? void setControl('resume') : void submit()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{confirm === 'resume' ? 'חידוש' : 'אישור והוספה לתור'}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </section>;
}