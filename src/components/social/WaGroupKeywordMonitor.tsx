import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Link } from '@tanstack/react-router';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { controlPersonalWaCampaign, getPersonalWaGroups } from '@/lib/personalWhatsAppCampaign.functions';
import { readWaGroupMonitor, saveWaGroupRule, changeWaGroupRule, runWaGroupRules, actOnWaGroupFinding } from '@/lib/waGroupMonitor.functions';
import { WA_MONITOR_MODES, type WaMonitorMode } from '@/lib/waGroupMonitorPolicy';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { ArrowLeft, Bell, Pause, Radar, Send, Hourglass, Pencil, Play, Plus, RefreshCw, Search, Trash2, UserRound, MessageCircle } from 'lucide-react';
import { toast } from 'sonner';
import { WaMonitorConversations } from './WaMonitorConversations';

type Data = Awaited<ReturnType<typeof readWaGroupMonitor>>;
type Rule = Data['rules'][number];
type Finding = Data['findings'][number];
const STATUS = { connected: { label: 'מחובר', cls: 'bg-success' }, pending: { label: 'ממתין לחיבור', cls: 'bg-warning' }, disconnected: { label: 'מנותק', cls: 'bg-destructive' } } as const;

export function WaGroupKeywordMonitor({ onBack, paused = false, onPause, onResume }: { onBack?: () => void; paused?: boolean; onPause?: () => void; onResume?: () => void }) {
  const workspace = useActiveWorkspaceOwnerId(); const qc = useQueryClient();
  const control = useServerFn(controlPersonalWaCampaign);
  const [resumeOpen, setResumeOpen] = useState(false);
  const [resumeConsent, setResumeConsent] = useState(false);
  const [controlling, setControlling] = useState(false);
  const read = useServerFn(readWaGroupMonitor); const save = useServerFn(saveWaGroupRule); const change = useServerFn(changeWaGroupRule); const run = useServerFn(runWaGroupRules); 
  const [editor, setEditor] = useState<Rule | null | undefined>(undefined); const [remove, setRemove] = useState<Rule | null>(null);
  const [quickKeywords, setQuickKeywords] = useState('');
  const [selected, setSelected] = useState<string[]>([]); const [busy, setBusy] = useState(false); const [filter, setFilter] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['wa-group-monitor', workspace], enabled: !!workspace, refetchInterval: 15000, queryFn: () => { if (!workspace) throw new Error('אין סביבת עבודה'); return read({ data: { workspace } }); } });
  const seenFindings = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!q.data) return;
    const ids = q.data.findings.filter(f => f.status === 'new').map(f => f.id);
    if (seenFindings.current && ids.some(id => !seenFindings.current?.has(id))) toast.info('התקבלו הודעות חדשות התואמות לחיפושים שלך');
    seenFindings.current = new Set(ids);
  }, [q.data]);
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['wa-group-monitor', workspace] }); };
  if (!workspace) return null;
  const data = q.data; const connected = data?.connection.status === 'connected';
  const setActivity = async (action: 'pause' | 'resume') => {
    setControlling(true);
    try { await control({ data: { workspace, action, acknowledged: action === 'resume' && resumeConsent } }); setResumeOpen(false); await Promise.all([qc.invalidateQueries({ queryKey: ['wa-group-monitor', workspace] }), qc.invalidateQueries({ queryKey: ['personal-wa-campaign', workspace] })]); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'עדכון הפעילות נכשל'); }
    finally { setControlling(false); }
  };
  const launch = async (ids: string[]) => {
    if (!ids.length || paused || data?.paused) return; setBusy(true);
    try { const r = await run({ data: { workspace, ids } }); toast.success(`נסרקו ${r.scanned} הודעות קבוצה · ${r.matched} תואמות · ${r.created} חדשות`); setSelected([]); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'הסריקה נכשלה'); } finally { setBusy(false); refresh(); }
  };
  const findings = (data?.findings ?? []).filter(f => !filter || f.rule_ids.includes(filter));
  const status = STATUS[data?.connection.status ?? 'disconnected'];
  return <section dir="rtl" className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="inline-flex items-center gap-2 text-xl font-bold"><Radar className="size-6" />ניטור קבוצות ושיחות</h2>
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" size="icon" aria-label="רענון" onClick={refresh}><RefreshCw className="size-4" /></Button>
        {selected.length > 0 && <Button variant="success" disabled={busy || paused || data?.paused || !connected || !selected.length} onClick={() => void launch(selected)}><Play className="size-4" />הרצת הנבחרים ({selected.length})</Button>}
        {data?.rules.some(r => r.enabled) && <Button variant="success" disabled={busy || paused || data?.paused || !connected} onClick={() => void launch((data?.rules ?? []).filter(r => r.enabled).map(r => r.id))}><Play className="size-4" />הרצת כל הפעילים</Button>}
        {onBack && <Button variant="ghost" size="icon" aria-label="חזרה לוואטסאפ אישי" onClick={onBack}><ArrowLeft className="size-5" /></Button>}
      </div>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3 border-y border-border py-3">
      <p className="text-sm text-muted-foreground">{paused || data?.paused ? 'הניטור והשליחות מושהים. החשבון נשאר מחובר.' : 'חיפושים פעילים מנטרים הודעות חדשות בקבוצות שנבחרו. הרצה ידנית בודקת גם הודעות מהיממה האחרונה.'}</p>
      {!onPause && <Button variant="outline" disabled={controlling} onClick={() => { if (paused || data?.paused) { if (onResume) onResume(); else { setResumeConsent(false); setResumeOpen(true); } } else void setActivity('pause'); }}>{paused || data?.paused ? <Play className="size-4" /> : <Pause className="size-4" />}{paused || data?.paused ? 'חידוש פעילות' : 'עצירת כל הפעילות'}</Button>}
    </div>
    <form className="space-y-3" onSubmit={event => { event.preventDefault(); setEditor(null); }}>
      <div className="flex h-12 items-center gap-2 rounded-md border border-input px-3"><Search className="size-5 shrink-0 text-muted-foreground" /><Input className="h-full min-w-0 flex-1 border-0 px-0 text-base" value={quickKeywords} onChange={event => setQuickKeywords(event.target.value)} placeholder="מילות מפתח לחיפוש, למשל דירה בהרצליה" aria-label="מילות מפתח לניטור" /></div>
      <div className="flex justify-start"><Button type="submit" variant="success"><Plus className="size-4" />יצירת חיפוש</Button></div>
    </form>
    {editor !== undefined && <RuleEditor initialKeywords={quickKeywords} workspace={workspace} connected={connected} rule={editor} onClose={() => setEditor(undefined)} onSave={async rule => { await save({ data: { workspace, ...(editor ? { id: editor.id } : {}), rule } }); setEditor(undefined); refresh(); }} />}
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-3 text-sm">
      {data?.connection.status === 'pending' ? <Hourglass className="size-4 text-warning" /> : <span className={`size-2.5 rounded-full ${status.cls}`} />}
      <span className="font-semibold">{status.label}</span>
      {data?.connection.phone && <span className="text-muted-foreground" dir="ltr">{data.connection.phone}</span>}
      {!connected && <span className="text-muted-foreground">{data?.connection.status === 'pending' ? 'החיבור בתהליך. השלימו את הקישור בטלפון.' : 'כדי לסרוק קבוצות יש לחבר את הוואטסאפ האישי (נדרש מנוי פעיל או ניסיון).'} <Link to="/profile" className="text-primary underline">מעבר לחיבורים</Link></span>}
    </div>
    <div className="grid gap-x-6 gap-y-3 border-b border-border pb-4 sm:grid-cols-2" aria-label="אפשרויות טיפול">
      <p className="text-sm"><Bell className="me-2 inline size-4" /><strong>התראה ובדיקה</strong> הממצא מוצג לך ללא שליחה.</p>
      <p className="text-sm"><UserRound className="me-2 inline size-4" /><strong>מענה בשמי</strong> כתיבה ושליחה שלך, ללא ריטה.</p>
      <p className="text-sm"><Pencil className="me-2 inline size-4" /><strong>חצי אוטומט</strong> ריטה מכינה טיוטה לאישורך.</p>
      <p className="text-sm"><MessageCircle className="me-2 inline size-4" /><strong>טייס אוטומטי</strong> באישור מפורש ריטה עונה לפונה וממשיכה באותה שיחה עד סיומה בלבד.</p>
    </div>
    {q.isLoading && <p className="text-sm text-muted-foreground">טוען…</p>}
    {q.isError && <p className="text-sm text-destructive">{q.error.message}</p>}
    {editor === undefined && !q.isLoading && !data?.rules.length && <div className="py-8 text-center text-muted-foreground"><Search className="mx-auto mb-2 size-6" /><p>אין חיפושים שמורים</p></div>}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{(data?.rules ?? []).map(rule => <article key={rule.id} className="min-w-0 space-y-3 rounded-lg border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-2">
        <label className="flex min-w-0 items-center gap-2"><Checkbox checked={selected.includes(rule.id)} disabled={!rule.enabled} aria-label={`בחירת ${rule.name}`} onCheckedChange={v => setSelected(p => v ? [...p, rule.id] : p.filter(x => x !== rule.id))} /><h2 className="break-words font-semibold">{rule.name}</h2></label>
        <Switch checked={rule.enabled && !!rule.event_activation_at} aria-label={`הפעלת ${rule.name}`} onCheckedChange={enabled => void change({ data: { workspace, id: rule.id, enabled } }).then(refresh).catch((e: Error) => toast.error(e.message))} />
      </div>
      <div className="flex flex-wrap gap-1">{rule.keywords.map(k => <Badge key={k} variant="secondary">{k}</Badge>)}</div>
      <p className={`text-xs ${rule.last_run_error ? 'text-destructive' : 'text-muted-foreground'}`}>{rule.enabled && rule.event_activation_at ? 'ניטור פעיל' : rule.enabled ? 'הרצה ידנית בלבד' : 'מושהה'}{rule.last_run_at ? ` · הרצה אחרונה ${new Date(rule.last_run_at).toLocaleString('he-IL')}${rule.last_found_count > 0 ? ` · ${rule.last_found_count} ממצאים` : ''}` : ' · טרם הורץ'}</p>
      <div className="flex justify-between gap-2">
        <Button size="sm" variant="success" disabled={busy || paused || data?.paused || !connected || !rule.enabled} onClick={() => void launch([rule.id])}><Play className="size-4" />הרצה</Button>
        <div className="flex gap-1"><Button variant="ghost" size="icon" aria-label={`עריכת ${rule.name}`} onClick={() => setEditor(rule)}><Pencil className="size-4" /></Button><Button variant="ghost" size="icon" aria-label={`מחיקת ${rule.name}`} onClick={() => setRemove(rule)}><Trash2 className="size-4" /></Button></div>
      </div>
    </article>)}</div>
    {(data?.findings ?? []).some(f => f.status === 'new') && <p role="status" className="border-s-4 border-warning bg-muted p-3 font-semibold">יש הודעות תואמות שממתינות לטיפול</p>}
    {(data?.findings.length ?? 0) > 0 && <div className="space-y-3">
      <h2 className="text-lg font-semibold">ממצאים</h2>
      <div className="flex gap-1 overflow-x-auto pb-1"><Button size="sm" variant={filter === null ? 'default' : 'ghost'} onClick={() => setFilter(null)}>הכל</Button>{(data?.rules ?? []).map(r => <Button key={r.id} size="sm" className="shrink-0" variant={filter === r.id ? 'default' : 'ghost'} onClick={() => setFilter(r.id)}>{r.name}</Button>)}</div>
      {!findings.length && <p className="text-sm text-muted-foreground">אין ממצאים</p>}
      <div className="grid items-start gap-3 lg:grid-cols-2">{findings.map(f => <FindingCard key={`${f.id}:${f.draft_version}:${f.status}`} finding={f} rules={data?.rules ?? []} workspace={workspace} paused={paused || !!data?.paused} onDone={refresh} />)}</div>
    </div>}

    <WaMonitorConversations paused={paused || !!data?.paused} />
    <Dialog open={resumeOpen} onOpenChange={setResumeOpen}><DialogContent dir="rtl"><DialogHeader><DialogTitle>חידוש פעילות</DialogTitle><DialogDescription>השליחות שכבר אישרת ימשיכו לפי התור והמגבלות. חיפושים פעילים חוזרים לנטר הודעות חדשות, ושליחות לא ודאיות לא יישלחו שוב.</DialogDescription></DialogHeader><label className="flex items-start gap-2"><Checkbox checked={resumeConsent} onCheckedChange={value => setResumeConsent(value === true)} />אני מאשר חידוש פעילות</label><DialogFooter><Button variant="success" disabled={!resumeConsent || controlling} onClick={() => void setActivity('resume')}>חידוש פעילות</Button><Button variant="outline" onClick={() => setResumeOpen(false)}>ביטול</Button></DialogFooter></DialogContent></Dialog>
    <Dialog open={!!remove} onOpenChange={o => { if (!o) setRemove(null); }}><DialogContent dir="rtl" className="max-w-md"><DialogHeader><DialogTitle>מחיקת חיפוש</DialogTitle></DialogHeader><p className="text-sm">למחוק את ״{remove?.name}״? הממצאים יישמרו.</p><div className="flex justify-between gap-2"><Button variant="ghost" onClick={() => setRemove(null)}>ביטול</Button><Button variant="destructive" onClick={() => { if (!remove) return; void change({ data: { workspace, id: remove.id, remove: true } }).then(() => { setRemove(null); setSelected(p => p.filter(x => x !== remove.id)); refresh(); }).catch((e: Error) => toast.error(e.message)); }}>אישור מחיקה</Button></div></DialogContent></Dialog>
  </section>;
}

function RuleEditor({ initialKeywords, rule, onClose, onSave, workspace, connected }: { initialKeywords: string; workspace: string; connected: boolean; rule: Rule | null; onClose: () => void; onSave: (r: { name: string; keywords: string[]; enabled: boolean; group_ids: string[] }) => Promise<void> }) {
  const readGroups = useServerFn(getPersonalWaGroups);
  const groups = useQuery({ queryKey: ['wa-monitor-groups', workspace], enabled: connected, retry: 1, staleTime: 60000, queryFn: () => readGroups({ data: { workspace } }) });
  const [groupIds, setGroupIds] = useState<string[]>(rule?.group_ids ?? []); const [groupFilter, setGroupFilter] = useState('');
  const [name, setName] = useState(rule?.name ?? initialKeywords.slice(0, 120)); const [keywords, setKeywords] = useState(rule ? rule.keywords.join('\n') : initialKeywords); const [saving, setSaving] = useState(false);
  const list = keywords.split(/[\n,]/).map(k => k.trim()).filter(Boolean);
  return <section dir="rtl" aria-label="עריכת חיפוש ניטור" className="space-y-4 border-y border-border py-5"><h2 className="text-lg font-semibold">{rule ? 'עריכת חיפוש' : 'חיפוש חדש'}</h2>
    <div className="space-y-3"><label className="block space-y-1 text-sm"><span>שם הכרטיסייה</span><Input value={name} onChange={e => setName(e.target.value)} placeholder="קונים בהרצליה" /></label>
      <label className="block space-y-1 text-sm"><span>מילות מפתח או ניסוח חופשי, שורה לכל ביטוי</span><Textarea rows={5} value={keywords} onChange={e => setKeywords(e.target.value)} placeholder={'מחפש דירה הרצליה\nקונה 4 חדרים'} /><span className="text-xs text-muted-foreground">ביטוי נמצא רק כשכל המילים שבו מופיעות בהודעה.</span></label>
      <div className="space-y-2 text-sm"><div className="flex items-center justify-between gap-2"><span>קבוצות לניטור ({groupIds.length ? groupIds.length : 'כולן'})</span>{groupIds.length > 0 && <Button type="button" size="sm" variant="ghost" onClick={() => setGroupIds([])}>כל הקבוצות</Button>}</div>
        <Input value={groupFilter} onChange={e => setGroupFilter(e.target.value)} placeholder="חיפוש קבוצה" aria-label="חיפוש קבוצה" />
        {groups.isLoading && <p role="status" className="text-muted-foreground">טוען קבוצות…</p>}
        {groups.isError && <div role="alert" className="flex items-center gap-2 text-destructive"><span className="flex-1">לא ניתן לטעון קבוצות כרגע</span><Button type="button" size="sm" variant="outline" onClick={() => void groups.refetch()}>נסו שוב</Button></div>}
        <div className="max-h-48 overflow-y-auto rounded-md border border-border p-2">{(groups.data ?? []).filter(g => !groupFilter.trim() || g.name.includes(groupFilter.trim())).map(g => <label key={g.id} className="flex min-w-0 items-center gap-2 py-1"><Checkbox checked={groupIds.includes(g.id)} onCheckedChange={v => setGroupIds(p => v === true ? [...new Set([...p, g.id])] : p.filter(x => x !== g.id))} /><span className="min-w-0 flex-1 truncate">{g.name}</span></label>)}{groups.isSuccess && !groups.data.length && <p className="text-muted-foreground">לא נמצאו קבוצות</p>}</div>
      </div></div>
    <div className="flex justify-between gap-2"><Button variant="success" disabled={saving || !name.trim() || !list.length} onClick={() => { setSaving(true); void onSave({ name: name.trim(), keywords: list.slice(0, 20), enabled: rule?.enabled ?? true, group_ids: groupIds.slice(0, 200) }).catch((e: Error) => toast.error(e.message)).finally(() => setSaving(false)); }}>שמירה והפעלת ניטור</Button><Button variant="ghost" onClick={onClose}>ביטול</Button></div>
  </section>;
}

function FindingCard({ finding: f, rules, workspace, paused, onDone }: { finding: Finding; rules: Rule[]; workspace: string; paused: boolean; onDone: () => void }) {
  const act = useServerFn(actOnWaGroupFinding);
  const [selfReply, setSelfReply] = useState(false);
  const [text, setText] = useState(f.draft_message ?? ''); const [busy, setBusy] = useState(false); const [confirmSend, setConfirmSend] = useState(false); const [autoConsent, setAutoConsent] = useState(false); const [autoOpen, setAutoOpen] = useState(false);
  const call = async (input: { action: 'mode' | 'draft' | 'send' | 'dismiss'; mode?: WaMonitorMode; confirmed?: boolean; text?: string }, ok?: string) => { setBusy(true); try { await act({ data: { workspace, id: f.id, ...input } }); if (ok) toast.success(ok); onDone(); } catch (e) { toast.error(e instanceof Error ? e.message : 'הפעולה נכשלה'); } finally { setBusy(false); } };
  const phone = f.sender_chat_id?.split('@')[0] ?? null; const sent = f.status === 'replied';
  return <article className="min-w-0 space-y-3 rounded-lg border border-border bg-card p-4">
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span className="font-semibold">{f.group_name ?? 'קבוצה'}</span><span className="text-xs text-muted-foreground">{f.message_at ? new Date(f.message_at).toLocaleString('he-IL') : ''}</span></div>
    <p className="text-sm text-muted-foreground">{f.sender_name ?? 'שולח'}{phone && <span dir="ltr" className="ms-2 inline-block">{phone.replace(/^972/, '0')}</span>}</p>
    <p className="whitespace-pre-wrap break-words text-[15px]">{f.content}</p>
    <div className="flex flex-wrap gap-1">{f.rule_ids.map(id => <Badge key={id} variant="outline">{rules.find(r => r.id === id)?.name ?? 'חיפוש שנמחק'}</Badge>)}{f.matched_keywords.map(k => <Badge key={k} variant="secondary">{k}</Badge>)}</div>
    <div className="flex flex-wrap gap-2">
      {f.lead_id && <Button asChild size="sm" variant="outline"><Link to="/lead-profile/$leadId" params={{ leadId: f.lead_id }}><UserRound className="size-4" />כרטיס</Link></Button>}
      {phone && <Button asChild size="sm" variant="outline"><a href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer"><MessageCircle className="size-4" />פתיחת שיחה</a></Button>}
    </div>
    {sent ? <p className="text-sm text-success">נשלחה הודעה {f.sent_at ? new Date(f.sent_at).toLocaleString('he-IL') : ''}</p> : <>
      <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="אופן הטיפול בממצא">{(Object.keys(WA_MONITOR_MODES) as WaMonitorMode[]).map(m => <Button key={m} size="sm" role="radio" aria-checked={f.mode === m} variant={f.mode === m ? 'default' : 'outline'} disabled={busy || paused || f.status === 'sending'} onClick={() => { setSelfReply(false); if (m === 'autopilot') { setAutoConsent(false); setAutoOpen(true); } else void call({ action: 'mode', mode: m }); }}>{m === 'manual' ? 'מענה ידני' : WA_MONITOR_MODES[m]}</Button>)}<Button size="sm" variant="outline" disabled={busy || paused} aria-pressed={selfReply && f.mode === 'manual'} onClick={() => { setSelfReply(true); void call({ action: 'mode', mode: 'manual' }); }}>מענה בשמי</Button></div>
      <p className="text-sm text-muted-foreground">{f.mode === 'autopilot' ? 'ריטה עונה וממשיכה באותה שיחה עד סיומה בלבד. אפשר לסיים בכל רגע בשיחות ההמשך.' : f.mode === 'copilot' ? 'ריטה מכינה טיוטה בלבד. אפשר לערוך אותה, ורק אישורך שולח אותה.' : selfReply ? 'התגובה נכתבת ונשלחת בשמך מהמספר האישי, ללא ריטה.' : 'הממצא מוצג לבדיקה שלך. לא נשלחת תגובה.'}</p>
      {f.mode === 'copilot' && <Button size="sm" variant="ghost" disabled={busy || paused} onClick={() => void call({ action: 'draft' }, 'ריטה ניסחה טיוטה')}>ניסוח מחדש ע״י ריטה</Button>}
      {f.status === 'new' && phone && <div className="space-y-2"><Textarea rows={3} value={text} onChange={e => setText(e.target.value)} placeholder={f.mode === 'manual' ? 'כתבו את ההודעה הפרטית לשולח' : 'טיוטה של ריטה'} />
        <label className="flex items-center gap-2 text-sm"><Checkbox checked={confirmSend} onCheckedChange={v => setConfirmSend(v === true)} />אני מאשר/ת לשלוח את ההודעה מהוואטסאפ האישי שלי</label>
        <div className="flex justify-between gap-2"><Button size="sm" variant="success" disabled={busy || paused || !confirmSend || !text.trim()} onClick={() => void call({ action: 'send', confirmed: true, text: text.trim() }, 'ההודעה נשלחה')}>אשר ושלח</Button><Button size="sm" variant="ghost" disabled={busy} onClick={() => void call({ action: 'dismiss' })}>הסתרה</Button></div></div>}
      {!phone && <p className="text-xs text-muted-foreground">מספר השולח לא זוהה, אפשר להגיב רק ידנית מתוך הקבוצה.</p>}
      {f.last_error && <p className="text-xs text-destructive">{f.last_error}</p>}
    </>}
    <Dialog open={autoOpen} onOpenChange={setAutoOpen}><DialogContent dir="rtl" className="max-w-md"><DialogHeader><DialogTitle>טייס אוטומטי של ריטה</DialogTitle></DialogHeader>
      <p className="text-sm">ריטה תנסח ותשלח הודעה פרטית לשולח ותמשיך לענות באותה שיחה עד סיומה בלבד. בקשת סיום או הפסקה מבטלת את ההמשך האוטומטי. שיחה חדשה דורשת אישור חדש.</p>
      <label className="flex items-center gap-2 text-sm"><Checkbox checked={autoConsent} onCheckedChange={v => setAutoConsent(v === true)} />אני מאשר לריטה להשיב בשמי בשיחה הזו עד סיומה</label>
      <div className="flex justify-between gap-2"><Button variant="ghost" onClick={() => setAutoOpen(false)}>ביטול</Button><Button variant="success" disabled={!autoConsent || busy || paused} onClick={() => { setAutoOpen(false); void call({ action: 'mode', mode: 'autopilot', confirmed: true }, 'ריטה שלחה את ההודעה'); }}>הפעלה</Button></div>
    </DialogContent></Dialog>
  </article>;
}
