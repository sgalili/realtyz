import { useEffect, useRef, useState } from 'react';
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
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Pencil, Play, Trash2, UserRound, MessageCircle } from 'lucide-react';
import { toast } from 'sonner';
import { WaMonitorConversations } from './WaMonitorConversations';
import { MonitoringRuleForm, type MonitoringFormValue } from './MonitoringRuleForm';
import { usePersonalWhatsAppSetup } from '@/components/profile/PersonalWhatsAppSubscriptionCard';
import { useAuth } from '@/hooks/useAuth';
import { usePersonalWaGroups } from '@/hooks/usePersonalWaGroups';
import { MONITORING_TREATMENTS, readMonitoringTreatment, saveMonitoringTreatment } from '@/lib/monitoringPresentation';
import { getPersonalWaAccounts } from '@/lib/personalWhatsAppAccounts.functions';
import { PersonalWaAccountSelector } from '@/components/campaigns/PersonalWaAccountSelector';
import { isPersonalWaAccountUsable } from '@/lib/personalWhatsAppAccounts';

function aiTermsText(value: unknown): string {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return '';
  return [...new Set(Object.values(value as Record<string, unknown>).flatMap(terms => Array.isArray(terms) ? terms.filter((t): t is string => typeof t === 'string') : []))].slice(0, 12).join(', ');
}
const SCAN_DAYS = { 1: 'יום אחרון', 3: '3 ימים', 7: 'שבוע' } as const;
type Data = Awaited<ReturnType<typeof readWaGroupMonitor>>;
type Rule = Data['rules'][number];
type Finding = Data['findings'][number];

export function WaGroupKeywordMonitor({ paused = false, accountId: controlledAccountId, onAccountChange }: { paused?: boolean; accountId?: string | null; onAccountChange?: (accountId: string) => void }) {
  const workspace = useActiveWorkspaceOwnerId();
  const { user } = useAuth();
  const qc = useQueryClient();
  const read = useServerFn(readWaGroupMonitor);
  const save = useServerFn(saveWaGroupRule);
  const change = useServerFn(changeWaGroupRule);
  const run = useServerFn(runWaGroupRules);
  const readGroups = useServerFn(getPersonalWaGroups);
  const readAccounts = useServerFn(getPersonalWaAccounts);
  const accountsQuery = useQuery({ queryKey: ['personal-wa-accounts', user?.id], enabled: !!user, queryFn: () => readAccounts() });
  const [ownAccountId, setOwnAccountId] = useState<string | null>(null);
  const accountId = controlledAccountId ?? ownAccountId;
  const setAccountId = (id: string) => { setOwnAccountId(id); onAccountChange?.(id); };
  const accounts = accountsQuery.data ?? [];
  const primary = accounts.find(account => !account.secondary);
  const resolvedAccountId = accountId ?? primary?.id ?? null;
  const switchable = accounts.filter(account => !!account.phone && isPersonalWaAccountUsable(account)).length > 1;
  const selectedAccount = accounts.find(account => account.id === resolvedAccountId);
  const setup = usePersonalWhatsAppSetup(selectedAccount?.secondary ? selectedAccount.id : undefined);
  const instance = setup.data?.instanceId;
  const [editor, setEditor] = useState<Rule | null>(null);
  const [formVersion, setFormVersion] = useState(0);
  const [remove, setRemove] = useState<Rule | null>(null);
  const [busy, setBusy] = useState(false);
  const [days, setDays] = useState<1 | 3 | 7>(1);
  const q = useQuery({ queryKey: ['wa-group-monitor', workspace, resolvedAccountId], enabled: !!workspace && !!resolvedAccountId, refetchInterval: 15000, queryFn: () => { if (!workspace) throw new Error('אין סביבת עבודה'); return read({ data: { workspace, accountId: resolvedAccountId ?? undefined } }); } });
  const groups = usePersonalWaGroups({ workspace: workspace ?? '', user: user?.id, instance, enabled: !!workspace && setup.data?.stage === 'connected', backgroundSync: true, read: () => { if (!workspace) throw new Error('אין סביבת עבודה'); return readGroups({ data: { workspace, accountId: resolvedAccountId ?? undefined } }); } });
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => { if (!q.data) return; const ids = q.data.findings.filter(f => f.status === 'new').map(f => f.id); if (seen.current && ids.some(id => !seen.current?.has(id))) toast.info('התקבלו הודעות חדשות התואמות לניטור'); seen.current = new Set(ids); }, [q.data]);
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['wa-group-monitor', workspace] }); };
  const reset = () => { setEditor(null); setFormVersion(value => value + 1); };
  if (!workspace) return null;
  const treatmentKey = (id: string) => `toraff:monitor-treatment:wa:${user?.id}:${workspace}:${id}`;
  async function submit(value: MonitoringFormValue) {
    if (!workspace) return;
    const result = await save({ data: { workspace, ...(editor ? { id: editor.id } : {}), accountId: resolvedAccountId ?? undefined, rule: { name: value.keywords.join(' · ').slice(0, 120), keywords: value.keywords, enabled: true, group_ids: value.groupIds } } });
    saveMonitoringTreatment(treatmentKey(result.id), value.treatment);
    toast.success('הניטור נשמר והופעל'); reset(); refresh();
  }
  const launch = async (id: string) => { if (paused || q.data?.paused) return; setBusy(true); try { const result = await run({ data: { workspace, ids: [id], days, accountId: resolvedAccountId ?? undefined } }); refresh(); toast.success(result.created ? `הסריקה הושלמה. נמצאו ${result.created} הודעות חדשות` : `הסריקה הושלמה. נבדקו ${result.scanned} הודעות ולא נמצאה התאמה חדשה`); } catch (e) { toast.error(e instanceof Error ? e.message : 'הסריקה נכשלה'); } finally { setBusy(false); } };
  const blocked = paused ? 'הניטור מושהה כרגע.' : q.data?.paused ? 'הוואטסאפ האישי מושהה אחרי שליחה שלא אומתה, ולכן גם הסריקה עצורה. חדשו את הפעילות בעמוד הקמפיינים, בגלגל ההגדרות.' : q.data && q.data.connection.status !== 'connected' ? 'הוואטסאפ האישי לא מחובר כרגע. חברו אותו כדי לסרוק.' : null;
  const rules = (q.data?.rules ?? []).filter(rule => !!rule.event_activation_at || rule.enabled === false);
  const findings = q.data?.findings ?? [];
  return <section dir="rtl" className="space-y-10">
    {switchable && <PersonalWaAccountSelector accounts={accounts} selectedIds={resolvedAccountId ? [resolvedAccountId] : []} activeId={resolvedAccountId} onActive={setAccountId} onChange={ids => { if (ids[0]) setAccountId(ids[0]); }} adding={false} />}
    <MonitoringRuleForm key={`${editor?.id ?? 'new'}:${formVersion}`} {...(editor ? { initial: { keywords: editor.keywords, groupIds: editor.group_ids, treatment: readMonitoringTreatment(treatmentKey(editor.id)) } } : {})} groups={groups.data ?? []} loading={groups.isLoading} error={groups.isError} onRefresh={() => void groups.refetch()} onSave={submit} onCancel={reset} />
    {q.isError && <p role="alert" className="text-base text-destructive">טעינת הניטורים נכשלה. <Button variant="link" onClick={refresh}>נסו שוב</Button></p>}
    {rules.length > 0 && <section className="space-y-4"><h2 className="text-xl font-semibold">הניטורים שלי</h2><div className="grid gap-4 sm:grid-cols-2">{rules.map(rule => <article key={rule.id} className="space-y-4 rounded-lg border border-border bg-card p-5"><div className="flex items-start justify-between gap-3"><h3 className="min-w-0 break-words text-lg font-semibold">{rule.keywords.join(' · ')}</h3><Switch checked={rule.enabled && !!rule.event_activation_at} aria-label={`הפעלת ${rule.name}`} onCheckedChange={enabled => void change({ data: { workspace, id: rule.id, enabled } }).then(refresh).catch((e: Error) => toast.error(e.message))} /></div><p className="text-base text-muted-foreground">{MONITORING_TREATMENTS[readMonitoringTreatment(treatmentKey(rule.id))]}</p>{aiTermsText(rule.ai_terms) && <p className="text-sm text-muted-foreground">ריטה מחפשת: {aiTermsText(rule.ai_terms)}</p>}{blocked && <p role="status" className="text-base text-muted-foreground">{blocked}</p>}<div className="flex gap-1" role="radiogroup" aria-label="טווח הסריקה">{([1, 3, 7] as const).map(value => <Button key={value} type="button" role="radio" aria-checked={days === value} size="sm" variant={days === value ? 'secondary' : 'ghost'} onClick={() => setDays(value)}>{SCAN_DAYS[value]}</Button>)}</div><div className="flex items-center justify-between gap-2"><Button variant="outline" disabled={busy || !q.data || !!blocked || !rule.enabled} onClick={() => void launch(rule.id)}><Play />{busy ? 'סורקים…' : 'סריקה עכשיו'}</Button><div className="flex gap-1"><Button variant="ghost" size="icon" aria-label={`עריכת ${rule.name}`} onClick={() => setEditor(rule)}><Pencil /></Button><Button variant="ghost" size="icon" aria-label={`מחיקת ${rule.name}`} onClick={() => setRemove(rule)}><Trash2 /></Button></div></div></article>)}</div></section>}
    {findings.length > 0 && <section className="space-y-4"><h2 className="text-xl font-semibold">הודעות שנמצאו</h2><div className="grid items-start gap-4 lg:grid-cols-2">{findings.map(f => <FindingCard key={`${f.id}:${f.draft_version}:${f.status}`} finding={f} rules={q.data?.rules ?? []} workspace={workspace} paused={paused || !!q.data?.paused} onDone={refresh} />)}</div></section>}
    <WaMonitorConversations paused={paused || !!q.data?.paused} />
    <Dialog open={!!remove} onOpenChange={open => { if (!open) setRemove(null); }}><DialogContent dir="rtl"><DialogHeader><DialogTitle>מחיקת ניטור</DialogTitle></DialogHeader><p className="text-base">למחוק את הניטור? הממצאים יישמרו.</p><div className="flex justify-between"><Button variant="destructive" onClick={() => { if (!remove) return; void change({ data: { workspace, id: remove.id, remove: true } }).then(() => { setRemove(null); refresh(); }).catch((e: Error) => toast.error(e.message)); }}>מחיקה</Button><Button variant="secondary" onClick={() => setRemove(null)}>ביטול</Button></div></DialogContent></Dialog>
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
