import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Send, RefreshCw, Pause, Play, Trash2, AlertTriangle, Clock, Check, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { getPersonalWaCampaign, getPersonalWaGroups, launchPersonalWaCampaign, controlPersonalWaCampaign } from '@/lib/personalWhatsAppCampaign.functions';
import { PERSONAL_WA_LIMITS } from '@/lib/personalWhatsAppCampaignPolicy';
import { ScheduledCountdown } from './ScheduledCountdown';
import { WhatsAppSafeUsageGuide } from './WhatsAppSafeUsageGuide';
import { PersonalWhatsAppSubscriptionCard, usePersonalWhatsAppSetup } from '@/components/profile/PersonalWhatsAppSubscriptionCard';
import { toast } from 'sonner';

export function PersonalWhatsAppCampaign({ workspace, direct }: { workspace: string; direct: React.ReactNode }) {
  const [kind, setKind] = useState('direct');
  const [message, setMessage] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<'launch' | 'resume' | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [batch, setBatch] = useState<string | null>(null);
  const readQueue = useServerFn(getPersonalWaCampaign);
  const readGroups = useServerFn(getPersonalWaGroups);
  const launch = useServerFn(launchPersonalWaCampaign);
  const control = useServerFn(controlPersonalWaCampaign);
  const client = useQueryClient();
  const key = ['personal-wa-campaign', workspace];
  const queue = useQuery({ queryKey: key, queryFn: () => readQueue({ data: { workspace } }), refetchInterval: 10000 });
  const personalSetup = usePersonalWhatsAppSetup();
  const groups = useQuery({ queryKey: ['personal-wa-groups', workspace], queryFn: () => readGroups({ data: { workspace } }), enabled: kind !== 'direct' && personalSetup.data?.stage === 'connected', retry: false, staleTime: 60000 });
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
    if (!acknowledged || busy || (kind !== 'group' && kind !== 'status')) return;
    setBusy(true);
    const launchId = batch ?? crypto.randomUUID();
    setBatch(launchId);
    try {
      const targets = kind === 'status' ? [{ id: 'status', name: 'סטורי' }] : (groups.data ?? []).filter(group => selected.includes(group.id));
      await launch({ data: { workspace, batch: launchId, kind, targets, message, acknowledged: true } });
      setConfirm(null); setBatch(null); setMessage(''); setSelected([]);
      await client.invalidateQueries({ queryKey: key });
      toast.success('הקמפיין נוסף לתור המדורג');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'השליחה נעצרה. בדקו את החיבור ואת תור הוואטסאפ'); }
    finally { setBusy(false); }
  }
  return <section dir="rtl" className="mx-auto w-full max-w-3xl space-y-5">
    <Tabs value={kind} onValueChange={value => { setKind(value); setSelected([]); setBatch(null); }}>
      <TabsList className="grid w-full grid-cols-3"><TabsTrigger value="direct">הודעות רשמיות</TabsTrigger><TabsTrigger value="group">קבוצות</TabsTrigger><TabsTrigger value="status">סטורי</TabsTrigger></TabsList>
      <TabsContent value="direct">{direct}</TabsContent>
    </Tabs>
    {kind !== 'direct' && <>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <h3 className="text-lg font-semibold text-foreground">הוואטסאפ האישי שלי · Green API</h3>
        <Button variant="ghost" size="icon" aria-label="רענון החיבור והתור" title="רענון החיבור והתור" onClick={() => { void groups.refetch(); void queue.refetch(); }}><RefreshCw className={groups.isFetching ? 'animate-spin motion-reduce:animate-none' : ''} /></Button>
      </div>
      <WhatsAppSafeUsageGuide />
      {(personalSetup.data?.stage !== 'connected' || groups.isError) && <PersonalWhatsAppSubscriptionCard />}
      {kind === 'status' && <p className="text-sm text-muted-foreground">הסטורי יהיה זמין לכל אנשי הקשר בהתאם להגדרות WhatsApp. נדרשת תמיכה בפרסומי סטורי בחיבור Green API שלך.</p>}
      {queue.isError && <p role="alert" className="text-destructive">{queue.error.message}</p>}
      {kind === 'group' && <div className="space-y-2">
        <p className="font-medium text-foreground">בחירת קבוצות · {selected.length}/{PERSONAL_WA_LIMITS.batch}</p>
        {groups.isPending && <p role="status" className="flex gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />טוען קבוצות מהחיבור האישי…</p>}
        {groups.isError && <p role="alert" className="text-destructive">הקבוצות אינן זמינות. יש לחבר את המספר האישי שלך תחת חיבורים, ולבדוק שאין אזהרה או שליחות ממתינות בוואטסאפ.</p>}
        {groups.data?.length === 0 && <p className="text-muted-foreground">אין קבוצות זמינות בחיבור האישי</p>}
        <div className="max-h-64 overflow-y-auto divide-y divide-border">
          {(groups.data ?? []).map(group => <label key={group.id} className="flex min-w-0 items-center gap-3 py-3">
            <Checkbox checked={selected.includes(group.id)} disabled={!selected.includes(group.id) && selected.length >= PERSONAL_WA_LIMITS.batch} onCheckedChange={checked => { setSelected(values => checked === true ? [...values, group.id] : values.filter(id => id !== group.id)); setBatch(null); }} />
            <span className="min-w-0 break-words text-foreground">{group.name}</span>
          </label>)}
        </div>
      </div>}
      <label className="block space-y-2"><span className="font-medium text-foreground">{kind === 'status' ? 'תוכן הסטורי' : 'תוכן ההודעה לקבוצות'}</span><Textarea value={message} maxLength={maxLength} onChange={event => { setMessage(event.target.value); setBatch(null); }} className="min-h-40 resize-y text-base" /><span className="block text-sm text-muted-foreground">{message.length}/{maxLength}</span></label>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <WhatsAppSafeUsageGuide />
        <Button onClick={() => openConfirmation('launch')} disabled={busy || paused || !message.trim() || message.length > maxLength || (kind === 'group' && !selected.length) || queue.isError || queue.isPending} className="gap-2"><Send className="h-4 w-4" />הוספה לתור</Button>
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
    <Dialog open={confirm !== null} onOpenChange={open => { if (!open && !busy) setConfirm(null); }}>
      <DialogContent dir="rtl" className="max-h-[85dvh] max-w-xl overflow-y-auto text-right"><DialogHeader className="text-right"><DialogTitle>אישור סיכון למספר הוואטסאפ האישי</DialogTitle><DialogDescription className="text-right">{confirm === 'resume' ? 'חידוש שליחות ממתינות' : kind === 'status' ? 'פרסום סטורי לכל אנשי הקשר בהתאם להגדרות WhatsApp' : `שליחה ל-${selected.length} קבוצות בחיבור האישי שלך`}</DialogDescription></DialogHeader>
        <p className="leading-relaxed text-foreground">אוטומציה בתדירות גבוהה, תוכן חוזר או הודעות לא רצויות דרך מספר אישי המחובר ל-Green API עלולים לגרום להגבלות זמניות או לחסימה קבועה של המספר. המכסות, המרווחים והעצירה האוטומטית אינם מבטיחים הגנה מחסימה.</p>
        <WhatsAppSafeUsageGuide />
        <label className="flex items-start gap-3 text-foreground"><Checkbox checked={acknowledged} onCheckedChange={value => setAcknowledged(value === true)} /><span>קראתי והבנתי את הסיכון. התוכן רצוי ומותר בקבוצות שנבחרו, ואני מאשר/ת שימוש בחיבור האישי שלי.</span></label>
        <DialogFooter className="flex-row justify-between gap-3"><Button variant="outline" disabled={busy} onClick={() => setConfirm(null)}>ביטול</Button><Button disabled={!acknowledged || busy} onClick={() => confirm === 'resume' ? void setControl('resume') : void submit()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{confirm === 'resume' ? 'חידוש' : 'אישור והוספה לתור'}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </section>;
}