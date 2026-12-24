import { usePublicWorkspace } from '@/components/demo/PublicWorkspaceProvider';
import { demoWaMonitorData, demoFbMonitorStack, demoPersonalWaAccounts } from '@/lib/demoMonitoring';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useAuth } from '@/hooks/useAuth';
import type { Database } from '@/integrations/supabase/types';
import { readMonitorStack, changeMonitorRule, runMonitorRule } from '@/lib/fbMonitor.functions';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { FbMonitorRuleEditor } from './FbMonitorRuleEditor';
import { MonitorList } from './MonitorList';
import type { MonitorSettingsValue } from './MonitorSettings';
import { ruleSettings } from '@/lib/monitorRuleView';
import { FbMonitorFinding } from './FbMonitorFinding';
import { saveMonitoringTreatment } from '@/lib/monitoringPresentation';
import { FacebookCloudConnectGate } from './FacebookCloudConnectGate';
import { useCloudSessionState } from '@/hooks/useCloudSession';
type Rule = Database['public']['Tables']['fb_monitor_rules']['Row'];
type Group = { group_id: string; group_name: string | null };
export function FbKeywordMonitor({ paused = false, pageId = null }: { paused?: boolean; pageId?: string | null }) {
  const workspace = useActiveWorkspaceOwnerId(); const { user } = useAuth(); const qc = useQueryClient();
  const cloud = useCloudSessionState();
  const demo = usePublicWorkspace();
  const read = useServerFn(readMonitorStack); const change = useServerFn(changeMonitorRule); const run = useServerFn(runMonitorRule);
  const [editor, setEditor] = useState<Rule | null>(null); const [version, setVersion] = useState(0);
  const [remove, setRemove] = useState<Rule | null>(null); const [focusId, setFocusId] = useState<string | null>(null); const [busy, setBusy] = useState<string[]>([]); const [expanded, setExpanded] = useState<string | null>(null); const [limit, setLimit] = useState(100);
  const [cachedGroups, setCachedGroups] = useState<Group[]>([]);
  const stack = useQuery({ queryKey: ['fb-monitor-stack', workspace, limit], enabled: !!workspace, queryFn: () => { if (!workspace) throw new Error('אין סביבת עבודה'); if (demo) return Promise.resolve(demoFbMonitorStack(workspace)); return read({ data: { workspace, limit } }); }, refetchInterval: q => q.state.data?.runs.some(r => r.status === 'running' || r.status === 'queued') ? 4000 : 15000 });
  const cacheKey = `toraff:monitor-groups:fb:${user?.id}:${workspace}`;
  useEffect(() => { setCachedGroups([]); try { const rows: unknown = JSON.parse(localStorage.getItem(cacheKey) ?? 'null'); if (Array.isArray(rows)) setCachedGroups(rows.filter((r): r is Group => !!r && typeof r.group_id === 'string' && (r.group_name === null || typeof r.group_name === 'string'))); } catch { /* Cache is optional. */ } }, [cacheKey]);
  useEffect(() => { if (!stack.data) return; try { localStorage.setItem(cacheKey, JSON.stringify(stack.data.groups)); } catch { /* Cache is optional. */ } }, [stack.data, cacheKey]);
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => { if (!stack.data) return; const ids = stack.data.matches.filter(m => m.status === 'new').map(m => m.id); if (seen.current && ids.some(id => !seen.current?.has(id))) toast.info('התקבלו ממצאים חדשים בפייסבוק'); seen.current = new Set(ids); }, [stack.data]);
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['fb-monitor-stack', workspace] }); };
  const reset = () => { setEditor(null); setVersion(v => v + 1); };
  if (!workspace) return null;
  const launch = async (id: string) => { setBusy(p => [...p, id]); try { await run({ data: { workspace, id, origin: window.location.origin } }); toast.success('הסריקה הועברה להרצה'); } catch (e) { toast.error(e instanceof Error ? e.message : 'הסריקה נכשלה'); } finally { setBusy(p => p.filter(x => x !== id)); refresh(); } };
  const data = stack.data;
  // Several business pages can be connected; each page shows its own monitors (older monitors with no page show on every page).
  const rules = (data?.rules ?? []).filter(rule => !pageId || !rule.page_ids.length || rule.page_ids.includes(pageId));
  const ruleIds = new Set(rules.map(rule => rule.id));
  const findings = (data?.matches ?? []).filter(m => m.status !== 'dismissed' && (!pageId || !m.rule_id || ruleIds.has(m.rule_id)));
  const fbKey = (id: string) => `toraff:monitor-treatment:fb:${user?.id}:${workspace}:${id}`;
  const fbGroups = (data?.groups.length ? data.groups : cachedGroups).map(g => ({ id: g.group_id, name: g.group_name ?? g.group_id, photo: (g as { group_icon?: string | null }).group_icon ?? null }));
  const updateSettings = (id: string, value: MonitorSettingsValue) => { saveMonitoringTreatment(fbKey(id), value.treatment); void change({ data: { workspace, id, patch: { group_ids: value.groupIds, scan_days: value.days, treatment: value.treatment } } }).then(refresh).catch((e: Error) => toast.error(e.message)); };
  const monitorList = <MonitorList focusId={focusId} rows={rules.map(rule => { const latest = data?.runs.find(r => r.rule_id === rule.id); const running = busy.includes(rule.id) || latest?.status === 'running' || latest?.status === 'queued'; return { id: rule.id, title: rule.keywords.join(' · '), enabled: rule.enabled, settings: ruleSettings(rule, fbKey(rule.id)), scanning: running, error: latest?.error ?? null, result: latest?.status === 'completed' ? ((latest as { found_count?: number | null }).found_count ? `נמצאו ${(latest as { found_count?: number | null }).found_count} ממצאים. הניטור ממשיך לרוץ ברקע` : 'לא נמצאו תוצאות בסריקה האחרונה. הניטור ממשיך לרוץ ברקע ויתריע על כל פוסט מתאים') : null, source: (() => { const ids = ruleSettings(rule, fbKey(rule.id)).groupIds; const started = (latest as { created_at?: string | null } | undefined)?.created_at; return `סורק בפייסבוק: ${ids.length ? `${ids.length} קבוצות נבחרות` : `כל הקבוצות${fbGroups.length ? ` (${fbGroups.length})` : ''}`} · ${started ? `נסרק לאחרונה ${new Date(started).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}` : 'עוד לא נסרק'}`; })() }; })} groups={fbGroups} groupsLoading={stack.isLoading} groupsError={stack.isError} onRefreshGroups={refresh} onToggle={(id, enabled) => void change({ data: { workspace, id, enabled } }).then(refresh).catch((e: Error) => toast.error(e.message))} onScan={id => void launch(id)} onEdit={id => setEditor(rules.find(rule => rule.id === id) ?? null)} onRemove={id => setRemove(rules.find(rule => rule.id === id) ?? null)} onSettings={updateSettings} />;
  return <section dir="rtl" className="space-y-10">
    {!demo && cloud.data && !cloud.data.active && <div className="space-y-3 rounded-lg border border-border bg-card p-4"><h2 className="text-lg font-semibold">חיבור קבוצות פייסבוק</h2><p className="text-base text-muted-foreground">כדי לסנכרן את הקבוצות מהחשבון שלך, התחברו לפייסבוק דרך סביבת הענן המאובטחת. הקבוצות השמורות יוצגו גם במהלך הסנכרון.</p><FacebookCloudConnectGate alwaysVisible onSynced={refresh} /></div>}
    <FbMonitorRuleEditor key={`${editor?.id ?? 'new'}:${version}:${pageId ?? ''}`} pageId={pageId} monitors={monitorList} onCreated={setFocusId} workspace={workspace} rule={editor} groups={data?.groups.length ? data.groups : cachedGroups} loading={stack.isLoading} error={stack.isError} onClose={reset} onSaved={refresh} />
    {stack.isError && <p role="alert" className="text-base text-destructive">טעינת הניטורים נכשלה. <Button variant="link" onClick={refresh}>נסו שוב</Button></p>}
    {findings.length > 0 && <section className="space-y-4"><h2 className="text-xl font-semibold">הודעות שנמצאו</h2><div className="grid items-start gap-4 lg:grid-cols-2">{findings.map(match => <FbMonitorFinding paused={paused} key={`${match.id}:${match.draft_version}`} match={match} expanded={expanded === match.id} onExpand={() => setExpanded(p => p === match.id ? null : match.id)} onSaved={refresh} labels={(data?.attributions ?? []).filter(a => a.match_id === match.id).map(a => a.matched_keywords.join(', '))} />)}</div>{findings.length >= limit && limit < 1000 && <Button variant="outline" onClick={() => setLimit(n => n + 100)}>ממצאים נוספים</Button>}</section>}
    <Dialog open={!!remove} onOpenChange={open => { if (!open) setRemove(null); }}><DialogContent dir="rtl"><DialogHeader><DialogTitle>מחיקת ניטור</DialogTitle></DialogHeader><p className="text-base">למחוק את הניטור? הממצאים והשיחות יישמרו.</p><div className="flex justify-between"><Button variant="destructive" onClick={() => { if (!remove) return; void change({ data: { workspace, id: remove.id, remove: true } }).then(() => { setRemove(null); refresh(); }).catch((e: Error) => toast.error(e.message)); }}>מחיקה</Button><Button variant="secondary" onClick={() => setRemove(null)}>ביטול</Button></div></DialogContent></Dialog>
  </section>;
}
