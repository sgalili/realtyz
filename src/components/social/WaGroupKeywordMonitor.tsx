import { usePublicWorkspace } from '@/components/demo/PublicWorkspaceProvider';
import { demoWaMonitorData, demoFbMonitorStack, demoPersonalWaAccounts, DEMO_WA_GROUPS } from '@/lib/demoMonitoring';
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
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { UserRound, Loader2, Sparkles, Radar } from 'lucide-react';
import { WhatsAppIcon } from '@/components/properties/WhatsAppIcon';
import { MonitorAutomationButton } from './MonitorAutomationButton';
import { toast } from 'sonner';
import { WaMonitorConversations } from './WaMonitorConversations';
import { WaGroupDiscovery } from './WaGroupDiscovery';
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

export function WaGroupKeywordMonitor({ paused = false, accountId: controlledAccountId, onAccountChange, showDiscovery = true }: { showDiscovery?: boolean; paused?: boolean; accountId?: string | null; onAccountChange?: (accountId: string) => void }) {
  const workspace = useActiveWorkspaceOwnerId();
  const { user } = useAuth();
  const qc = useQueryClient();
  const demo = usePublicWorkspace();
  const read = useServerFn(readWaGroupMonitor);
  const save = useServerFn(saveWaGroupRule);
  const change = useServerFn(changeWaGroupRule);
  const run = useServerFn(runWaGroupRules);
  const readGroups = useServerFn(getPersonalWaGroups);
  const readAccounts = useServerFn(getPersonalWaAccounts);
  const accountsQuery = useQuery({ queryKey: ['personal-wa-accounts', user?.id, demo ? 'demo' : 'live'], enabled: !!user || !!demo, queryFn: () => demo ? Promise.resolve(demoPersonalWaAccounts()) : readAccounts() });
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
  const q = useQuery({ queryKey: ['wa-group-monitor', workspace, resolvedAccountId], enabled: !!workspace && !!resolvedAccountId, refetchInterval: demo ? false : 15000, queryFn: () => { if (!workspace) throw new Error('אין סביבת עבודה'); if (demo) return Promise.resolve(demoWaMonitorData(workspace)); return read({ data: { workspace, accountId: resolvedAccountId ?? undefined } }); } });
  const groups = usePersonalWaGroups({ workspace: workspace ?? '', user: user?.id, instance, enabled: !!workspace && setup.data?.stage === 'connected', backgroundSync: true, read: () => { if (!workspace) throw new Error('אין סביבת עבודה'); if (demo) return Promise.resolve(DEMO_WA_GROUPS as never); return readGroups({ data: { workspace, accountId: resolvedAccountId ?? undefined } }); } });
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
  async function submit(value: MonitoringFormValue, id?: string) {
    if (!workspace) return;
    const result = await save({ data: { workspace, ...(id ? { id } : {}), accountId: resolvedAccountId ?? undefined, rule: { name: value.keywords.join(' · ').slice(0, 120), keywords: value.keywords, enabled: true, group_ids: value.groupIds, scan_days: value.days, treatment: value.treatment } } });
    saveMonitoringTreatment(treatmentKey(result.id), value.treatment);
    toast.success(id ? 'הניטור עודכן' : 'הניטור נשמר והופעל'); setFocusId(result.id); reset(); refresh();
  }
  // The last scan's outcome stays on its monitor until the next scan.
  const [scanResults, setScanResults] = useState<Record<string, string | null>>({});
  const launch = async (id: string) => { setBusy(id); setScanResults(current => ({ ...current, [id]: null })); try { const result = await run({ data: { workspace, ids: [id], accountId: resolvedAccountId ?? undefined } }); refresh(); const text = result.created ? `נמצאו ${result.created} הודעות חדשות. הניטור ממשיך לרוץ ברקע` : `לא נמצאו תוצאות חדשות מתוך ${result.scanned} הודעות שנבדקו. הניטור ממשיך לרוץ ברקע ויתריע על כל הודעה מתאימה`; setScanResults(current => ({ ...current, [id]: text })); toast.success(text); } catch (e) { toast.error(e instanceof Error ? e.message : 'הסריקה נכשלה'); refresh(); } finally { setBusy(null); } };
  const blocked = q.data && q.data.connection.status !== 'connected' ? 'הוואטסאפ האישי לא מחובר כרגע. חברו אותו כדי לסרוק.' : null;
  const rules = (q.data?.rules ?? []).filter(rule => !!rule.event_activation_at || rule.enabled === false);
  const findings = q.data?.findings ?? [];
  const orphans = findings.filter(f => !f.rule_ids.some(id => rules.some(rule => rule.id === id)));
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
  const monitorList = <MonitorList focusId={focusId} rows={rules.map(rule => ({ id: rule.id, title: rule.keywords.join(' · '), enabled: rule.enabled && !!rule.event_activation_at, settings: settingsOf(rule), terms: aiTermsText((rule as { ai_terms?: unknown }).ai_terms), error: rule.last_run_error, result: scanResults[rule.id], scanning: busy === rule.id, source: sourceOf(rule),
    actions: <MonitorAutomationButton value={settingsOf(rule).treatment} onChange={treatment => updateSettings(rule.id, { ...settingsOf(rule), treatment })} />,
    findings: (() => { const own = findings.filter(f => f.rule_ids.includes(rule.id)); return { count: own.length, node: own.map(f => <FindingCard key={`${f.id}:${f.draft_version}:${f.status}`} finding={f} workspace={workspace} paused={paused || !!q.data?.paused} onDone={refresh} />) }; })() }))}
    renderEditor={(id, close) => { const rule = rules.find(r => r.id === id); return rule ? <MonitoringRuleForm key={`edit:${id}`} initial={{ keywords: rule.keywords, ...settingsOf(rule) }} groups={groupOptions} loading={groups.isLoading} error={groups.isError} onRefresh={() => void groups.refetch()} onSave={async value => { await submit(value, id); close(); }} onCancel={close} /> : null; }} groups={groupOptions} groupsLoading={groups.isLoading} groupsError={groups.isError} onRefreshGroups={() => void groups.refetch()} note={blocked} onToggle={(id, enabled) => void change({ data: { workspace, id, enabled } }).then(refresh).catch((e: Error) => toast.error(e.message))} onScan={id => void launch(id)} onEdit={id => setEditor(rules.find(rule => rule.id === id) ?? null)} onRemove={id => setRemove(rules.find(rule => rule.id === id) ?? null)} onSettings={updateSettings} />;
  return <section dir="rtl" className="space-y-10">
    <section aria-label="ניטור בקבוצות שלי" className="space-y-3 rounded-2xl border border-sky-200 bg-sky-50/40 p-4">
      <div className="flex items-center gap-2"><Radar className="h-5 w-5 text-sky-700" aria-hidden /><h2 className="text-lg font-semibold">ניטור בקבוצות שלי</h2></div>
      <p className="text-sm text-muted-foreground">ריטה סורקת את הקבוצות שאתם כבר חברים בהן ומתריעה על הודעות שמתאימות למילים שלכם.</p>
  <MonitoringRuleForm key={`new:${formVersion}`} monitors={monitorList} groups={groupOptions} loading={groups.isLoading} error={groups.isError} onRefresh={() => void groups.refetch()} onSave={submit} onCancel={reset} />
    </section>
    {q.isError && <p role="alert" className="text-base text-destructive">{/[\u0590-\u05FF]/.test((q.error as Error)?.message ?? '') ? `${(q.error as Error).message}.` : 'טעינת הניטורים נכשלה.'} <Button variant="link" onClick={refresh}>נסו שוב</Button></p>}
    {orphans.length > 0 && <section className="space-y-3"><h2 className="text-lg font-semibold">הודעות מניטורים שנמחקו ({orphans.length})</h2><div className="grid items-start gap-3 lg:grid-cols-2">{orphans.map(f => <FindingCard key={`${f.id}:${f.draft_version}:${f.status}`} finding={f} workspace={workspace} paused={paused || !!q.data?.paused} onDone={refresh} />)}</div></section>}
    {showDiscovery && <WaGroupDiscovery workspace={workspace} />}
    <WaMonitorConversations paused={paused || !!q.data?.paused} />
    <Dialog open={!!remove} onOpenChange={open => { if (!open) setRemove(null); }}><DialogContent dir="rtl"><DialogHeader><DialogTitle>מחיקת ניטור</DialogTitle></DialogHeader><p className="text-base">למחוק את הניטור? הממצאים יישמרו.</p><div className="flex justify-between"><Button variant="destructive" onClick={() => { if (!remove) return; void change({ data: { workspace, id: remove.id, remove: true } }).then(() => { setRemove(null); refresh(); }).catch((e: Error) => toast.error(e.message)); }}>מחיקה</Button><Button variant="secondary" onClick={() => setRemove(null)}>ביטול</Button></div></DialogContent></Dialog>
  </section>;
}

/** Keywords that were found are marked in the message itself. */
function Highlighted({ text, keywords }: { text: string; keywords: string[] }) {
  const words = [...new Set(keywords.flatMap(k => k.split(/\s+/)).map(w => w.trim()).filter(w => w.length > 1))];
  if (!words.length) return <>{text}</>;
  const re = new RegExp(`(${words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return <>{text.split(re).map((part, i) => i % 2 ? <mark key={i} className="rounded bg-[#fde68a] px-0.5 text-foreground">{part}</mark> : part)}</>;
}

function FindingCard({ finding: f, workspace, paused, onDone }: { finding: Finding; workspace: string; paused: boolean; onDone: () => void }) {
  const act = useServerFn(actOnWaGroupFinding);
  const [text, setText] = useState(f.draft_message ?? '');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [questions, setQuestions] = useState<string[]>([]);
  const [answer, setAnswer] = useState('');
  const phone = f.sender_chat_id?.split('@')[0] ?? null;
  const sent = f.status === 'replied';
  const canReply = f.status === 'new' && !!phone;
  // A new draft from Rita replaces the text box, unless the broker already started writing their own.
  const lastDraft = useRef(f.draft_message ?? '');
  useEffect(() => { const next = f.draft_message ?? ''; if (next && next !== lastDraft.current) { setText(current => (!current.trim() || current === lastDraft.current ? next : current)); lastDraft.current = next; } }, [f.draft_message]);
  const draft = async (guidance?: string, quiet = false) => {
    setBusy(true);
    try {
      const result = await act({ data: { workspace, id: f.id, action: 'draft', ...(guidance ? { guidance } : {}) } }) as { questions?: string[]; draft_message?: string | null };
      if (result?.draft_message) { setText(result.draft_message); lastDraft.current = result.draft_message; }
      setQuestions(result?.questions ?? []); setAnswer(''); onDone();
    } catch (e) { if (!quiet) toast.error(e instanceof Error ? e.message : 'הניסוח נכשל'); }
    finally { setBusy(false); }
  };
  // Rita always prepares a draft in her wording, even when the message gives little to go on.
  const drafted = useRef(false);
  useEffect(() => { if (canReply && !f.draft_message && !f.last_error && !paused && !drafted.current) { drafted.current = true; void draft(undefined, true); } }, [canReply, f.draft_message, paused]); // eslint-disable-line react-hooks/exhaustive-deps
  const send = async () => { setBusy(true); try { await act({ data: { workspace, id: f.id, action: 'send', confirmed: true, text: text.trim() } }); toast.success('ההודעה נשלחה'); setConfirm(false); onDone(); } catch (e) { toast.error(e instanceof Error ? e.message : 'השליחה נכשלה'); } finally { setBusy(false); } };
  const who = f.sender_name ?? (phone ? phone.replace(/^972/, '0') : 'השולח');
  // Some senders have no saved name and WhatsApp returns their number as the name: show the number once.
  const nameIsNumber = !!f.sender_name && !!phone && f.sender_name.replace(/\D/g, '').replace(/^0/, '972') === phone;
  const senderLabel = nameIsNumber ? '' : (f.sender_name ?? 'שולח');
  return <article className="min-w-0 space-y-2 rounded-lg border border-border bg-card p-3">
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{f.group_name ?? 'קבוצה'}</p>
        <p className="text-xs text-muted-foreground">{senderLabel}{phone && <span dir="ltr" className={senderLabel ? 'ms-2 inline-block' : 'inline-block'}>{phone.replace(/^972/, '0')}</span>}{f.message_at ? ` · ${new Date(f.message_at).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}` : ''}</p>
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        {f.lead_id && <Button asChild size="icon" variant="ghost" className="h-9 w-9" aria-label="כרטיס לקוח"><Link to="/lead-profile/$leadId" params={{ leadId: f.lead_id }}><UserRound className="size-5" /></Link></Button>}
        {phone && <a href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer" aria-label="פתיחת שיחה בוואטסאפ" title="פתיחת שיחה בוואטסאפ" className="inline-flex h-9 w-9 items-center justify-center rounded-md hover:bg-muted"><WhatsAppIcon className="h-6 w-6 text-[#25d366]" /></a>}
      </div>
    </div>
    <p className="whitespace-pre-wrap break-words text-[15px] leading-6"><Highlighted text={f.content ?? ''} keywords={f.matched_keywords ?? []} /></p>
    {sent ? <p className="text-sm text-success">נשלחה הודעה {f.sent_at ? new Date(f.sent_at).toLocaleString('he-IL') : ''}</p> : canReply ? <div className="space-y-2">
      <Textarea rows={3} value={text} onChange={e => setText(e.target.value)} placeholder={busy ? 'ריטה מנסחת טיוטה…' : 'טיוטה של ריטה'} />
      {questions.length > 0 && <div className="space-y-2 rounded-md bg-muted/60 p-2">
        <p className="text-sm font-semibold">כדי לדייק את התשובה, ריטה שואלת:</p>
        <ul className="list-inside list-disc text-sm">{questions.map(q => <li key={q}>{q}</li>)}</ul>
        <div className="flex gap-2"><Textarea rows={2} value={answer} onChange={e => setAnswer(e.target.value)} placeholder="התשובה שלך" className="min-h-0" /><Button size="sm" variant="secondary" disabled={busy || !answer.trim()} onClick={() => void draft(answer.trim())}>עדכון הטיוטה</Button></div>
      </div>}
      <div className="flex items-center justify-between gap-2">
        <Button size="sm" variant="success" disabled={busy || paused || !text.trim()} onClick={() => setConfirm(true)}>אשר ושלח</Button>
        <Button size="sm" variant="ghost" disabled={busy || paused} onClick={() => void draft()}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}ניסוח מחדש ע״י ריטה</Button>
      </div>
    </div> : !phone ? <p className="text-xs text-muted-foreground">מספר השולח לא זוהה, אפשר להגיב רק ידנית מתוך הקבוצה.</p> : null}
    {f.last_error && <p className={`text-xs ${f.last_error.startsWith('ריטה ממליצה') ? 'text-muted-foreground' : 'text-destructive'}`}>{f.last_error}</p>}
    <Dialog open={confirm} onOpenChange={setConfirm}><DialogContent dir="rtl" className="max-w-md"><DialogHeader><DialogTitle>שליחת הודעה פרטית</DialogTitle></DialogHeader>
      <p className="text-sm">ההודעה תישלח מהוואטסאפ האישי שלך ל{who} (נמען אחד).</p>
      <p className="whitespace-pre-wrap rounded-md bg-muted p-2 text-sm">{text.trim()}</p>
      <div className="flex justify-between gap-2"><Button variant="success" disabled={busy || paused} onClick={() => void send()}>אישור ושליחה</Button><Button variant="ghost" onClick={() => setConfirm(false)}>ביטול</Button></div>
    </DialogContent></Dialog>
  </article>;
}
