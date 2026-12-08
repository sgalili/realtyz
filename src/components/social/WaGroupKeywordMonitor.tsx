import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Link } from '@tanstack/react-router';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { getPersonalWaGroups } from '@/lib/personalWhatsAppCampaign.functions';
import { readWaGroupMonitor, saveWaGroupRule, changeWaGroupRule, runWaGroupRules, actOnWaGroupFinding } from '@/lib/waGroupMonitor.functions';
import { WA_MONITOR_MODES, type WaMonitorMode } from '@/lib/waGroupMonitorPolicy';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Hourglass, Pencil, Play, Plus, RefreshCw, Search, Trash2, UserRound, MessageCircle } from 'lucide-react';
import { toast } from 'sonner';

type Data = Awaited<ReturnType<typeof readWaGroupMonitor>>;
type Rule = Data['rules'][number];
type Finding = Data['findings'][number];
const STATUS = { connected: { label: 'מחובר', cls: 'bg-emerald-500' }, pending: { label: 'ממתין לחיבור', cls: 'bg-amber-500' }, disconnected: { label: 'מנותק', cls: 'bg-destructive' } } as const;

export function WaGroupKeywordMonitor() {
  const workspace = useActiveWorkspaceOwnerId(); const qc = useQueryClient();
  const read = useServerFn(readWaGroupMonitor); const save = useServerFn(saveWaGroupRule); const change = useServerFn(changeWaGroupRule); const run = useServerFn(runWaGroupRules); 
  const [editor, setEditor] = useState<Rule | null | undefined>(undefined); const [remove, setRemove] = useState<Rule | null>(null);
  const [selected, setSelected] = useState<string[]>([]); const [busy, setBusy] = useState(false); const [filter, setFilter] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['wa-group-monitor', workspace], enabled: !!workspace, queryFn: () => { if (!workspace) throw new Error('אין סביבת עבודה'); return read({ data: { workspace } }); } });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['wa-group-monitor', workspace] }); };
  if (!workspace) return null;
  const data = q.data; const connected = data?.connection.status === 'connected';
  const launch = async (ids: string[]) => {
    if (!ids.length) return; setBusy(true);
    try { const r = await run({ data: { workspace, ids } }); toast.success(`נסרקו ${r.scanned} הודעות קבוצה · ${r.matched} תואמות · ${r.created} חדשות`); setSelected([]); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'הסריקה נכשלה'); } finally { setBusy(false); refresh(); }
  };
  const findings = (data?.findings ?? []).filter(f => !filter || f.rule_ids.includes(filter));
  const status = STATUS[data?.connection.status ?? 'disconnected'];
  return <section dir="rtl" className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-xl font-bold">ניטור קבוצות ושיחות</h1>
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" size="icon" aria-label="רענון" onClick={refresh}><RefreshCw className="size-4" /></Button>
        <Button variant="outline" disabled={busy || !connected || !selected.length} onClick={() => void launch(selected)}><Play className="size-4" />הרצת הנבחרים ({selected.length})</Button>
        <Button variant="outline" disabled={busy || !connected || !data?.rules.some(r => r.enabled)} onClick={() => void launch((data?.rules ?? []).filter(r => r.enabled).map(r => r.id))}><Play className="size-4" />הרצת כל הפעילים</Button>
        <Button onClick={() => setEditor(null)}><Plus className="size-4" />חיפוש חדש</Button>
      </div>
    </div>
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-3 text-sm">
      {data?.connection.status === 'pending' ? <Hourglass className="size-4 text-amber-500" /> : <span className={`size-2.5 rounded-full ${status.cls}`} />}
      <span className="font-semibold">{status.label}</span>
      {data?.connection.phone && <span className="text-muted-foreground" dir="ltr">{data.connection.phone}</span>}
      {!connected && <span className="text-muted-foreground">{data?.connection.status === 'pending' ? 'החיבור בתהליך. השלימו את הקישור בטלפון.' : 'כדי לסרוק קבוצות יש לחבר את הוואטסאפ האישי (נדרש מנוי פעיל או ניסיון).'} <Link to="/profile" className="text-primary underline">מעבר לחיבורים</Link></span>}
    </div>
    {q.isLoading && <p className="text-sm text-muted-foreground">טוען…</p>}
    {q.isError && <p className="text-sm text-destructive">{q.error.message}</p>}
    {!q.isLoading && !data?.rules.length && <div className="py-8 text-center text-muted-foreground"><Search className="mx-auto mb-2 size-6" /><p>אין חיפושים שמורים</p></div>}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{(data?.rules ?? []).map(rule => <article key={rule.id} className="min-w-0 space-y-3 rounded-lg border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-2">
        <label className="flex min-w-0 items-center gap-2"><Checkbox checked={selected.includes(rule.id)} disabled={!rule.enabled} aria-label={`בחירת ${rule.name}`} onCheckedChange={v => setSelected(p => v ? [...p, rule.id] : p.filter(x => x !== rule.id))} /><h2 className="break-words font-semibold">{rule.name}</h2></label>
        <Switch checked={rule.enabled} aria-label={`הפעלת ${rule.name}`} onCheckedChange={enabled => void change({ data: { workspace, id: rule.id, enabled } }).then(refresh).catch((e: Error) => toast.error(e.message))} />
      </div>
      <div className="flex flex-wrap gap-1">{rule.keywords.map(k => <Badge key={k} variant="secondary">{k}</Badge>)}</div>
      <p className={`text-xs ${rule.last_run_error ? 'text-destructive' : 'text-muted-foreground'}`}>{rule.enabled ? 'פעיל' : 'מושהה'}{rule.last_run_at ? ` · הרצה אחרונה ${new Date(rule.last_run_at).toLocaleString('he-IL')} · ${rule.last_found_count} ממצאים` : ' · טרם הורץ'}</p>
      <div className="flex justify-between gap-2">
        <Button size="sm" variant="outline" disabled={busy || !connected || !rule.enabled} onClick={() => void launch([rule.id])}><Play className="size-4" />הרצה</Button>
        <div className="flex gap-1"><Button variant="ghost" size="icon" aria-label={`עריכת ${rule.name}`} onClick={() => setEditor(rule)}><Pencil className="size-4" /></Button><Button variant="ghost" size="icon" aria-label={`מחיקת ${rule.name}`} onClick={() => setRemove(rule)}><Trash2 className="size-4" /></Button></div>
      </div>
    </article>)}</div>
    <div className="space-y-3">
      <h2 className="text-lg font-semibold">ממצאים</h2>
      <div className="flex gap-1 overflow-x-auto pb-1"><Button size="sm" variant={filter === null ? 'default' : 'ghost'} onClick={() => setFilter(null)}>הכל</Button>{(data?.rules ?? []).map(r => <Button key={r.id} size="sm" className="shrink-0" variant={filter === r.id ? 'default' : 'ghost'} onClick={() => setFilter(r.id)}>{r.name}</Button>)}</div>
      {!findings.length && <p className="text-sm text-muted-foreground">אין ממצאים</p>}
      <div className="grid items-start gap-3 lg:grid-cols-2">{findings.map(f => <FindingCard key={`${f.id}:${f.draft_version}:${f.status}`} finding={f} rules={data?.rules ?? []} workspace={workspace} onDone={refresh} />)}</div>
    </div>
    {editor !== undefined && <RuleEditor workspace={workspace} connected={connected} rule={editor} onClose={() => setEditor(undefined)} onSave={async rule => { await save({ data: { workspace, ...(editor ? { id: editor.id } : {}), rule } }); setEditor(undefined); refresh(); }} />}
    <Dialog open={!!remove} onOpenChange={o => { if (!o) setRemove(null); }}><DialogContent dir="rtl" className="max-w-md"><DialogHeader><DialogTitle>מחיקת חיפוש</DialogTitle></DialogHeader><p className="text-sm">למחוק את ״{remove?.name}״? הממצאים יישמרו.</p><div className="flex justify-between gap-2"><Button variant="ghost" onClick={() => setRemove(null)}>ביטול</Button><Button variant="destructive" onClick={() => { if (!remove) return; void change({ data: { workspace, id: remove.id, remove: true } }).then(() => { setRemove(null); setSelected(p => p.filter(x => x !== remove.id)); refresh(); }).catch((e: Error) => toast.error(e.message)); }}>אישור מחיקה</Button></div></DialogContent></Dialog>
  </section>;
}

function RuleEditor({ rule, onClose, onSave, workspace, connected }: { workspace: string; connected: boolean; rule: Rule | null; onClose: () => void; onSave: (r: { name: string; keywords: string[]; enabled: boolean; group_ids: string[] }) => Promise<void> }) {
  const readGroups = useServerFn(getPersonalWaGroups);
  const groups = useQuery({ queryKey: ['wa-monitor-groups', workspace], enabled: connected, retry: 1, staleTime: 60000, queryFn: () => readGroups({ data: { workspace } }) });
  const [groupIds, setGroupIds] = useState<string[]>(rule?.group_ids ?? []); const [groupFilter, setGroupFilter] = useState('');
  const [name, setName] = useState(rule?.name ?? ''); const [keywords, setKeywords] = useState((rule?.keywords ?? []).join('\n')); const [saving, setSaving] = useState(false);
  const list = keywords.split(/[\n,]/).map(k => k.trim()).filter(Boolean);
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}><DialogContent dir="rtl" className="max-w-lg"><DialogHeader><DialogTitle>{rule ? 'עריכת חיפוש' : 'חיפוש חדש'}</DialogTitle></DialogHeader>
    <div className="space-y-3"><label className="block space-y-1 text-sm"><span>שם הכרטיסייה</span><Input value={name} onChange={e => setName(e.target.value)} placeholder="קונים בהרצליה" /></label>
      <label className="block space-y-1 text-sm"><span>מילות מפתח או ניסוח חופשי, שורה לכל ביטוי</span><Textarea rows={5} value={keywords} onChange={e => setKeywords(e.target.value)} placeholder={'מחפש דירה הרצליה\nקונה 4 חדרים'} /><span className="text-xs text-muted-foreground">ביטוי נמצא רק כשכל המילים שבו מופיעות בהודעה.</span></label>
      <div className="space-y-2 text-sm"><div className="flex items-center justify-between gap-2"><span>קבוצות לניטור ({groupIds.length ? groupIds.length : 'כולן'})</span>{groupIds.length > 0 && <Button type="button" size="sm" variant="ghost" onClick={() => setGroupIds([])}>כל הקבוצות</Button>}</div>
        <Input value={groupFilter} onChange={e => setGroupFilter(e.target.value)} placeholder="חיפוש קבוצה" aria-label="חיפוש קבוצה" />
        {groups.isLoading && <p role="status" className="text-muted-foreground">טוען קבוצות…</p>}
        {groups.isError && <div role="alert" className="flex items-center gap-2 text-destructive"><span className="flex-1">לא ניתן לטעון קבוצות כרגע</span><Button type="button" size="sm" variant="outline" onClick={() => void groups.refetch()}>נסו שוב</Button></div>}
        <div className="max-h-48 overflow-y-auto rounded-md border border-border p-2">{(groups.data ?? []).filter(g => !groupFilter.trim() || g.name.includes(groupFilter.trim())).map(g => <label key={g.id} className="flex min-w-0 items-center gap-2 py-1"><Checkbox checked={groupIds.includes(g.id)} onCheckedChange={v => setGroupIds(p => v === true ? [...new Set([...p, g.id])] : p.filter(x => x !== g.id))} /><span className="min-w-0 flex-1 truncate">{g.name}</span></label>)}{groups.isSuccess && !groups.data.length && <p className="text-muted-foreground">לא נמצאו קבוצות</p>}</div>
      </div></div>
    <div className="flex justify-between gap-2"><Button variant="ghost" onClick={onClose}>ביטול</Button><Button disabled={saving || !name.trim() || !list.length} onClick={() => { setSaving(true); void onSave({ name: name.trim(), keywords: list.slice(0, 20), enabled: rule?.enabled ?? true, group_ids: groupIds.slice(0, 200) }).catch((e: Error) => toast.error(e.message)).finally(() => setSaving(false)); }}>שמירה</Button></div>
  </DialogContent></Dialog>;
}

function FindingCard({ finding: f, rules, workspace, onDone }: { finding: Finding; rules: Rule[]; workspace: string; onDone: () => void }) {
  const act = useServerFn(actOnWaGroupFinding);
  const [text, setText] = useState(f.draft_message ?? ''); const [busy, setBusy] = useState(false); const [confirmSend, setConfirmSend] = useState(false); const [autoConsent, setAutoConsent] = useState(false); const [autoOpen, setAutoOpen] = useState(false);
  const call = async (input: { action: 'mode' | 'draft' | 'send' | 'dismiss'; mode?: WaMonitorMode; confirmed?: boolean; text?: string }, ok?: string) => { setBusy(true); try { await act({ data: { workspace, id: f.id, ...input } }); if (ok) toast.success(ok); onDone(); } catch (e) { toast.error(e instanceof Error ? e.message : 'הפעולה נכשלה'); } finally { setBusy(false); } };
  const phone = f.sender_chat_id?.split('@')[0] ?? null; const sent = f.status === 'replied';
  return <article className="min-w-0 space-y-3 rounded-lg border border-border bg-card p-4">
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span className="font-semibold">{f.group_name ?? 'קבוצה'}</span><span className="text-xs text-muted-foreground">{f.message_at ? new Date(f.message_at).toLocaleString('he-IL') : ''}</span></div>
    <p className="text-sm text-muted-foreground">{f.sender_name ?? 'שולח'}{phone && <span dir="ltr" className="ms-2">{phone.replace(/^972/, '0')}</span>}</p>
    <p className="whitespace-pre-wrap break-words text-[15px]">{f.content}</p>
    <div className="flex flex-wrap gap-1">{f.rule_ids.map(id => <Badge key={id} variant="outline">{rules.find(r => r.id === id)?.name ?? 'חיפוש שנמחק'}</Badge>)}{f.matched_keywords.map(k => <Badge key={k} variant="secondary">{k}</Badge>)}</div>
    <div className="flex flex-wrap gap-2">
      {f.lead_id && <Button asChild size="sm" variant="outline"><Link to="/lead-profile/$leadId" params={{ leadId: f.lead_id }}><UserRound className="size-4" />כרטיס</Link></Button>}
      {phone && <Button asChild size="sm" variant="outline"><a href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer"><MessageCircle className="size-4" />פתיחת שיחה</a></Button>}
    </div>
    {sent ? <p className="text-sm text-emerald-600">נשלחה הודעה {f.sent_at ? new Date(f.sent_at).toLocaleString('he-IL') : ''}</p> : <>
      <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="מצב ריטה">{(Object.keys(WA_MONITOR_MODES) as WaMonitorMode[]).map(m => <Button key={m} size="sm" role="radio" aria-checked={f.mode === m} variant={f.mode === m ? 'default' : 'outline'} disabled={busy || f.status === 'sending'} onClick={() => m === 'autopilot' ? setAutoOpen(true) : void call({ action: 'mode', mode: m })}>{WA_MONITOR_MODES[m]}</Button>)}</div>
      {f.mode === 'copilot' && <Button size="sm" variant="ghost" disabled={busy} onClick={() => void call({ action: 'draft' }, 'ריטה ניסחה טיוטה')}>ניסוח מחדש ע״י ריטה</Button>}
      {f.status === 'new' && phone && <div className="space-y-2"><Textarea rows={3} value={text} onChange={e => setText(e.target.value)} placeholder={f.mode === 'manual' ? 'כתבו את ההודעה הפרטית לשולח' : 'טיוטה של ריטה'} />
        <label className="flex items-center gap-2 text-sm"><Checkbox checked={confirmSend} onCheckedChange={v => setConfirmSend(v === true)} />אני מאשר/ת לשלוח את ההודעה מהוואטסאפ האישי שלי</label>
        <div className="flex justify-between gap-2"><Button size="sm" variant="ghost" disabled={busy} onClick={() => void call({ action: 'dismiss' })}>הסתרה</Button><Button size="sm" disabled={busy || !confirmSend || !text.trim()} onClick={() => void call({ action: 'send', confirmed: true, text: text.trim() }, 'ההודעה נשלחה')}>אשר ושלח</Button></div></div>}
      {!phone && <p className="text-xs text-muted-foreground">מספר השולח לא זוהה, אפשר להגיב רק ידנית מתוך הקבוצה.</p>}
      {f.last_error && <p className="text-xs text-destructive">{f.last_error}</p>}
    </>}
    <Dialog open={autoOpen} onOpenChange={setAutoOpen}><DialogContent dir="rtl" className="max-w-md"><DialogHeader><DialogTitle>טייס אוטומטי של ריטה</DialogTitle></DialogHeader>
      <p className="text-sm">ריטה תנסח ותשלח מיד הודעה פרטית אחת לשולח מהוואטסאפ האישי שלך. המשך השיחה יוצג לך לטיפול. ההסכמה חלה על הממצא הזה בלבד.</p>
      <label className="flex items-center gap-2 text-sm"><Checkbox checked={autoConsent} onCheckedChange={v => setAutoConsent(v === true)} />אני מסכים/ה שריטה תשלח בשמי עבור הממצא הזה</label>
      <div className="flex justify-between gap-2"><Button variant="ghost" onClick={() => setAutoOpen(false)}>ביטול</Button><Button disabled={!autoConsent || busy} onClick={() => { setAutoOpen(false); void call({ action: 'mode', mode: 'autopilot', confirmed: true }, 'ריטה שלחה את ההודעה'); }}>הפעלה</Button></div>
    </DialogContent></Dialog>
  </article>;
}
