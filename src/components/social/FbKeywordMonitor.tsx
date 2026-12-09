import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useAuth } from '@/hooks/useAuth';
import type { Database } from '@/integrations/supabase/types';
import { readMonitorStack, changeMonitorRule, runMonitorRule } from '@/lib/fbMonitor.functions';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Play, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { FbMonitorRuleEditor } from './FbMonitorRuleEditor';
import { FbMonitorFinding } from './FbMonitorFinding';
import { MONITORING_TREATMENTS, readMonitoringTreatment } from '@/lib/monitoringPresentation';
import { FacebookCloudConnectGate } from './FacebookCloudConnectGate';
import { useCloudSessionState } from '@/hooks/useCloudSession';
type Rule = Database['public']['Tables']['fb_monitor_rules']['Row'];
type Group = { group_id: string; group_name: string | null };
export function FbKeywordMonitor({ paused = false }: { paused?: boolean }) {
  const workspace = useActiveWorkspaceOwnerId(); const { user } = useAuth(); const qc = useQueryClient();
  const cloud = useCloudSessionState();
  const read = useServerFn(readMonitorStack); const change = useServerFn(changeMonitorRule); const run = useServerFn(runMonitorRule);
  const [editor, setEditor] = useState<Rule | null>(null); const [version, setVersion] = useState(0);
  const [remove, setRemove] = useState<Rule | null>(null); const [busy, setBusy] = useState<string[]>([]); const [expanded, setExpanded] = useState<string | null>(null); const [limit, setLimit] = useState(100);
  const [cachedGroups, setCachedGroups] = useState<Group[]>([]);
  const stack = useQuery({ queryKey: ['fb-monitor-stack', workspace, limit], enabled: !!workspace, queryFn: () => { if (!workspace) throw new Error('אין סביבת עבודה'); return read({ data: { workspace, limit } }); }, refetchInterval: q => q.state.data?.runs.some(r => r.status === 'running' || r.status === 'queued') ? 4000 : 15000 });
  const cacheKey = `toraff:monitor-groups:fb:${user?.id}:${workspace}`;
  useEffect(() => { setCachedGroups([]); try { const rows: unknown = JSON.parse(localStorage.getItem(cacheKey) ?? 'null'); if (Array.isArray(rows)) setCachedGroups(rows.filter((r): r is Group => !!r && typeof r.group_id === 'string' && (r.group_name === null || typeof r.group_name === 'string'))); } catch { /* Cache is optional. */ } }, [cacheKey]);
  useEffect(() => { if (!stack.data) return; try { localStorage.setItem(cacheKey, JSON.stringify(stack.data.groups)); } catch { /* Cache is optional. */ } }, [stack.data, cacheKey]);
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => { if (!stack.data) return; const ids = stack.data.matches.filter(m => m.status === 'new').map(m => m.id); if (seen.current && ids.some(id => !seen.current?.has(id))) toast.info('התקבלו ממצאים חדשים בפייסבוק'); seen.current = new Set(ids); }, [stack.data]);
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['fb-monitor-stack', workspace] }); };
  const reset = () => { setEditor(null); setVersion(v => v + 1); };
  if (!workspace) return null;
  const launch = async (id: string) => { if (paused) return; setBusy(p => [...p, id]); try { await run({ data: { workspace, id, origin: window.location.origin } }); toast.success('הסריקה הועברה להרצה'); } catch (e) { toast.error(e instanceof Error ? e.message : 'הסריקה נכשלה'); } finally { setBusy(p => p.filter(x => x !== id)); refresh(); } };
  const data = stack.data;
  const findings = (data?.matches ?? []).filter(m => m.status !== 'dismissed');
  return <section dir="rtl" className="space-y-10">
    {cloud.data && !cloud.data.active && <div className="space-y-3 rounded-lg border border-border bg-card p-4"><h2 className="text-lg font-semibold">חיבור קבוצות פייסבוק</h2><p className="text-base text-muted-foreground">כדי לסנכרן את הקבוצות מהחשבון שלך, התחברו לפייסבוק דרך סביבת הענן המאובטחת. הקבוצות השמורות יוצגו גם במהלך הסנכרון.</p><FacebookCloudConnectGate alwaysVisible onSynced={refresh} /></div>}
    <FbMonitorRuleEditor key={`${editor?.id ?? 'new'}:${version}`} workspace={workspace} rule={editor} groups={data?.groups.length ? data.groups : cachedGroups} loading={stack.isLoading} error={stack.isError} onClose={reset} onSaved={refresh} />
    {stack.isError && <p role="alert" className="text-base text-destructive">טעינת הניטורים נכשלה. <Button variant="link" onClick={refresh}>נסו שוב</Button></p>}
    {!!data?.rules.length && <section className="space-y-4"><h2 className="text-xl font-semibold">הניטורים שלי</h2><div className="grid gap-4 sm:grid-cols-2">{data.rules.map(rule => { const latest = data.runs.find(r => r.rule_id === rule.id); const running = busy.includes(rule.id) || latest?.status === 'running' || latest?.status === 'queued'; return <article key={rule.id} className="min-w-0 space-y-4 rounded-lg border border-border bg-card p-5"><div className="flex items-start justify-between gap-3"><h3 className="min-w-0 break-words text-lg font-semibold">{rule.keywords.join(' · ')}</h3><Switch checked={rule.enabled} aria-label={`הפעלת ${rule.name}`} onCheckedChange={enabled => void change({ data: { workspace, id: rule.id, enabled } }).then(refresh).catch((e: Error) => toast.error(e.message))} /></div><p className="text-base text-muted-foreground">{MONITORING_TREATMENTS[readMonitoringTreatment(`toraff:monitor-treatment:fb:${user?.id}:${workspace}:${rule.id}`)]}</p>{running && <p role="status" className="text-base text-muted-foreground">סריקה בתהליך</p>}{latest?.error && <p role="alert" className="text-base text-destructive">הסריקה נכשלה. אפשר לנסות שוב.</p>}<div className="flex items-center justify-between gap-2"><Button variant="outline" disabled={running || paused || !rule.enabled} onClick={() => void launch(rule.id)}><Play />סריקה עכשיו</Button><div className="flex gap-1"><Button variant="ghost" size="icon" aria-label={`עריכת ${rule.name}`} onClick={() => setEditor(rule)}><Pencil /></Button><Button variant="ghost" size="icon" aria-label={`מחיקת ${rule.name}`} onClick={() => setRemove(rule)}><Trash2 /></Button></div></div></article>; })}</div></section>}
    {findings.length > 0 && <section className="space-y-4"><h2 className="text-xl font-semibold">הודעות שנמצאו</h2><div className="grid items-start gap-4 lg:grid-cols-2">{findings.map(match => <FbMonitorFinding paused={paused} key={`${match.id}:${match.draft_version}`} match={match} expanded={expanded === match.id} onExpand={() => setExpanded(p => p === match.id ? null : match.id)} onSaved={refresh} labels={(data?.attributions ?? []).filter(a => a.match_id === match.id).map(a => a.matched_keywords.join(', '))} />)}</div>{findings.length >= limit && limit < 1000 && <Button variant="outline" onClick={() => setLimit(n => n + 100)}>ממצאים נוספים</Button>}</section>}
    <Dialog open={!!remove} onOpenChange={open => { if (!open) setRemove(null); }}><DialogContent dir="rtl"><DialogHeader><DialogTitle>מחיקת ניטור</DialogTitle></DialogHeader><p className="text-base">למחוק את הניטור? הממצאים והשיחות יישמרו.</p><div className="flex justify-between"><Button variant="destructive" onClick={() => { if (!remove) return; void change({ data: { workspace, id: remove.id, remove: true } }).then(() => { setRemove(null); refresh(); }).catch((e: Error) => toast.error(e.message)); }}>מחיקה</Button><Button variant="secondary" onClick={() => setRemove(null)}>ביטול</Button></div></DialogContent></Dialog>
  </section>;
}
