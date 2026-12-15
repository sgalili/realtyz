import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Link } from '@tanstack/react-router';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { getPersonalWaGroups, healPersonalWaPause } from '@/lib/personalWhatsAppCampaign.functions';
import { readWaGroupMonitor, saveWaGroupRule, changeWaGroupRule, runWaGroupRules, actOnWaGroupFinding } from '@/lib/waGroupMonitor.functions';
import { WA_MONITOR_MODES, type WaMonitorMode } from '@/lib/waGroupMonitorPolicy';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { UserRound, MessageCircle } from 'lucide-react';
import { toast } from 'sonner';
import { WaMonitorConversations } from './WaMonitorConversations';
import { MonitoringRuleForm, type MonitoringFormValue } from './MonitoringRuleForm';
import { MonitorList } from './MonitorList';
import { SCAN_DAYS } from './MonitorSettings';
import type { MonitorSettingsValue } from './MonitorSettings';
import { ruleSettings } from '@/lib/monitorRuleView';
import { usePersonalWhatsAppSetup } from '@/components/profile/PersonalWhatsAppSubscriptionCard';
import { useAuth } from '@/hooks/useAuth';
import { usePersonalWaGroups } from '@/hooks/usePersonalWaGroups';
import { MONITORING_TREATMENTS, readMonitoringTreatment, saveMonitoringTreatment } from '@/lib/monitoringPresentation';
import { getPersonalWaAccounts } from '@/lib/personalWhatsAppAccounts.functions';
import { isPersonalWaAccountUsable } from '@/lib/personalWhatsAppAccounts';

function aiTermsText(value: unknown): string {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return '';
  return [...new Set(Object.values(value as Record<string, unknown>).flatMap(terms => Array.isArray(terms) ? terms.filter((t): t is string => typeof t === 'string') : []))].slice(0, 12).join(', ');
}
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
  const selectedAccount = accounts.find(account => account.id === resolvedAccountId);
  const setup = usePersonalWhatsAppSetup(selectedAccount?.secondary ? selectedAccount.id : undefined);
  const instance = setup.data?.instanceId;
  const [editor, setEditor] = useState<Rule | null>(null);
  const [formVersion, setFormVersion] = useState(0);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [remove, setRemove] = useState<Rule | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['wa-group-monitor', workspace, resolvedAccountId], enabled: !!workspace && !!resolvedAccountId, refetchInterval: 15000, queryFn: () => { if (!workspace) throw new Error('אין סביבת עבודה'); return read({ data: { workspace, accountId: resolvedAccountId ?? undefined } }); } });
  const groups = usePersonalWaGroups({ workspace: workspace ?? '', user: user?.id, instance, enabled: !!workspace && setup.data?.stage === 'connected', backgroundSync: true, read: () => { if (!workspace) throw new Error('אין סביבת עבודה'); return readGroups({ data: { workspace, accountId: resolvedAccountId ?? undefined } }); } });
  const heal = useServerFn(healPersonalWaPause);
  const healed = useRef(false);
  // A leftover safety pause is cleared quietly, so monitoring and replies keep running.
  useEffect(() => { if (!q.data?.paused || healed.current || !workspace) return; healed.current = true; void heal({ data: { workspace, accountId: resolvedAccountId ?? undefined } }).then(refresh).catch(() => {}); }, [q.data?.paused]); // eslint-disable-line react-hooks/exhaustive-deps
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => { if (!q.data) return; const ids = q.data.findings.filter(f => f.status === 'new').map(f => f.id); if (seen.current && ids.some(id => !seen.current?.has(id))) toast.info('התקבלו הודעות חדשות התואמות לניטור'); seen.current = new Set(ids); }, [q.data]);
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['wa-group-monitor', workspace] }); };
  const reset = () => { setEditor(null); setFormVersion(value => value + 1); };
  if (!workspace) return null;
  const treatmentKey = (id: string) => `toraff:monitor-treatment:wa:${user?.id}:${workspace}:${id}`;
  async function submit(value: MonitoringFormValue) {
    if (!workspace) return;
    const result = await save({ data: { workspace, ...(editor ? { id: editor.id } : {}), accountId: resolvedAccountId ?? undefined, rule: { name: value.keywords.join(' · ').slice(0, 120), keywords: value.keywords, enabled: true, group_ids: value.groupIds, scan_days: value.days, treatment: value.treatment } } });
    saveMonitoringTreatment(treatmentKey(result.id), value.treatment);
    toast.success('הניטור נשמר והופעל'); setFocusId(result.id); reset(); refresh();
  }
  // The last scan's outcome stays on its monitor until the next scan.
  const [scanResults, setScanResults] = useState<Record<string, string | null>>({});
  const launch = async (id: string) => { setBusy(id); setScanResults(current => ({ ...current, [id]: null })); try { const result = await run({ data: { workspace, ids: [id], accountId: resolvedAccountId ?? undefined } }); refresh(); const text = result.created ? `נמצאו ${result.created} הודעות חדשות. הניטור ממשיך לרוץ ברקע` : `לא נמצאו תוצאות חדשות מתוך ${result.scanned} הודעות שנבדקו. הניטור ממשיך לרוץ ברקע ויתריע על כל הודעה מתאימה`; setScanResults(current => ({ ...current, [id]: text })); toast.success(text); } catch (e) { toast.error(e instanceof Error ? e.message : 'הסריקה נכשלה'); refresh(); } finally { setBusy(null); } };
  const blocked = q.data && q.data.connection.status !== 'connected' ? 'הוואטסאפ האישי לא מחובר כרגע. חברו אותו כדי לסרוק.' : null;
  const rules = (q.data?.rules ?? []).filter(rule => !!rule.event_activation_at || rule.enabled === false);
  const findings = q.data?.findings ?? [];
  const settingsOf = (rule: Rule) => ruleSettings(rule, treatmentKey(rule.id));
  const updateSettings = (id: string, value: MonitorSettingsValue) => { saveMonitoringTreatment(treatmentKey(id), value.treatment); qc.setQueryData<Data>(['wa-group-monitor', workspace, resolvedAccountId], old => old ? { ...old, rules: old.rules.map(rule => rule.id === id ? { ...rule, group_ids: value.groupIds, scan_days: value.days, treatment: value.treatment } : rule) } : old); void change({ data: { workspace, id, patch: { group_ids: value.groupIds, scan_days: value.days, treatment: value.treatment } } }).then(refresh).catch((e: Error) => toast.error(e.message)); };
  const groupOptions = (groups.data ?? []).map(g => ({ id: g.id, name: g.name, photo: g.photo ?? null, archived: !!(g as { archived?: boolean }).archived }));
  // Where each monitor looks, so an empty result is clearly "nothing found there" and not a silent failure.
  const sourceOf = (rule: Rule) => {
    const r = rule as Rule & { group_ids?: string[] | null; scan_days?: number | null; last_run_at?: string | null; last_found_count?: number | null };
    const chosen = Array.isArray(r.group_ids) ? r.group_ids.length : 0;
    const where = chosen ? `${chosen} קבוצות נבחרות` : `כל הקבוצות${groupOptions.length ? ` (${groupOptions.length})` : ''}`;
    const days = SCAN_DAYS[(r.scan_days ?? 1) as keyof typeof SCAN_DAYS] ?? 'יום אחרון';
    const last = r.last_run_at ? `נסרק לאחרונה ${new Date(r.last_run_at).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })} · נמצאו ${r.last_found_count ?? 0}` : 'עוד לא נסרק';
    return `סורק בוואטסאפ האישי: ${where} · טווח: ${days} · ${last}`;
  };
  const monitorList = <MonitorList focusId={focusId} rows={rules.map(rule => ({ id: rule.id, title: rule.keywords.join(' · '), enabled: rule.enabled && !!rule.event_activation_at, settings: settingsOf(rule), terms: aiTermsText((rule as { ai_terms?: unknown }).ai_terms), error: rule.last_run_error, result: scanResults[rule.id], scanning: busy === rule.id, source: sourceOf(rule) }))} groups={groupOptions} groupsLoading={groups.isLoading} groupsError={groups.isError} onRefreshGroups={() => void groups.refetch()} note={blocked} onToggle={(id, enabled) => void change({ data: { workspace, id, enabled } }).then(refresh).catch((e: Error) => toast.error(e.message))} onScan={id => void launch(id)} onEdit={id => setEditor(rules.find(rule => rule.id === id) ?? null)} onRemove={id => setRemove(rules.find(rule => rule.id === id) ?? null)} onSettings={updateSettings} />;
  return <section dir="rtl" className="space-y-10">
    <MonitoringRuleForm key={`${editor?.id ?? 'new'}:${formVersion}`} {...(editor ? { initial: { keywords: editor.keywords, ...settingsOf(editor) } } : {})} monitors={monitorList} groups={groupOptions} loading={groups.isLoading} error={groups.isError} onRefresh={() => void groups.refetch()} onSave={submit} onCancel={reset} />
    {q.isError && <p role="alert" className="text-base text-destructive">טעינת הניטורים נכשלה. <Button variant="link" onClick={refresh}>נסו שוב</Button></p>}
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
