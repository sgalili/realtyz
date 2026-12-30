import { useEffect, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownWideNarrow, Bot, ChevronDown, Loader2, RefreshCw, ScanSearch, Settings2, Unplug, Users, ThumbsUp, ThumbsDown, MessagesSquare } from 'lucide-react';
import { useNavigate } from '@/lib/router-compat';
import { readSuperAdminViewState, saveSuperAdminViewState } from '@/lib/superAdminViewState';
import { BulkBrokerWhatsAppScan } from './BulkBrokerWhatsAppScan';
import { BulkBrokerRegistryRecheck } from './BulkBrokerRegistryRecheck';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useSuperAdminGate } from '@/hooks/useSuperAdminGate';
import { brokerWhatsAppRequest, withBrokerStatusSlot } from '@/lib/brokerWhatsAppRequest';
import { useAuth } from '@/hooks/useAuth';
import { brokerUserError } from '../../../supabase/functions/_shared/brokerRecovery';
import { ScannerActionConfirm } from './ScannerActionConfirm';
import { formatPhoneDisplay } from '@/lib/formatPhone';
import type { DiscoveryRowState, DiscoverySortMode } from '@/lib/brokerDiscoveryPriority';
import { scannerDelayReason, scannerFailureReason, scannerWorkerState, workerStateLabels } from '@/lib/brokerScannerState';
import { BrokerGenderSort } from './BrokerGenderSort';
import { ManualPendingOffice } from './ManualPendingOffice';
import { BrokerInviteBatchMenu } from './BrokerInviteBatchMenu';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuLabel } from '@/components/ui/dropdown-menu';
import { PendingBrokerFilterIcon } from './PendingBrokerFilterIcon';
import { BrokerWaAudit, BrokerWaAuditWatcher } from './BrokerWaAudit';
import { Ticks } from '@/components/inbox/PersonalWaChatBubbles';
import { deliveryOptions, pendingBrokerOptions, replyModeOptions, replySignalOptions, type DeliveryFilter, type PendingBrokerFilter, type ReplyModeFilter, type ReplySignalFilter } from '@/lib/pendingBrokerFilters';
import { useAdminImportJobs } from '@/hooks/useAdminImportJobs';
import { importEntityProgress, pendingRedLicenses, type WaitingLicense } from '@/lib/brokerAdminMetrics';
import { supabase } from '@/integrations/supabase/client';

const LIVE_JOB = new Set(['pending_source', 'reading_source', 'ready', 'sending', 'awaiting_reply']);

export type ScannerSettings = { scanner_phone?: string | null; enabled: boolean; paused: boolean; pause_reason: string | null; daily_cap: number; jitter_min_seconds: number; jitter_max_seconds: number; start_hour: number; end_hour: number; error_threshold: number; max_outstanding?: number; next_send_at?: string | null; connected?: boolean; webhook_ready?: boolean; worker_seen_at?: string | null; worker_rejected_at?: string | null; config_checked_at?: string | null; reconnect_after?: string | null };
export type ScannerStatus = { overview?: { done: number; total: number; rows: DiscoveryRowState[] }; batch_progress?: { done: number; total: number } | null; settings: ScannerSettings; credentials_ready: boolean; used_today: number; manual_replies: number; queue_ahead?: number; outstanding?: boolean; outstanding_until?: string | null; job?: { id: string; status: string; last_error: string | null; reply_deadline?: string | null; next_source_at?: string | null; lease_until?: string | null; send_reserved_at?: string | null } | null; contact?: { whatsapp_phone: string } | null; phone_conflict?: { broker_id: string; name: string | null; source: string | null } | null };
export async function scannerCall(body: Record<string, unknown>) {
  const call = () => brokerWhatsAppRequest<ScannerStatus & { ok?: boolean; resumed?: boolean; reason?: string; error?: string }>('broker-whatsapp-scanner', body);
  return body.action === 'status' && body.broker_id ? withBrokerStatusSlot(call) : call();
}
const reasons: Record<string, string> = { not_configured: 'טרם הוגדר', configuration_changed: 'ההגדרות נשמרו · מתחבר מחדש', scanner_reconnect_pending: 'ממתין לחיבור מחדש', scanner_reconnect_superseded: 'מצב הקו השתנה במהלך החיבור', user_paused: 'הושהה ידנית', scanner_disconnected: 'הקו מנותק · ממתין לחיבור מחדש', scanner_webhook_not_configured: 'הוובהוק אינו מוגדר בקו', scanner_phone_not_dedicated: 'הקו אינו ייעודי', scanner_instance_in_use_by_workspace: 'הקו כבר משמש חשבון אחר', scanner_credentials_missing: 'חסרים פרטי קו', scanner_phone_is_broker_contact: 'הסריקה נעצרה: המספר של קו הסריקה רשום אצל מתווך כמספר הוואטסאפ שלו', save_settings_first: 'יש לשמור הגדרות תחילה', scanner_not_ready: 'הקו אינו מוכן', scanner_provider_unavailable: 'שירות Green API אינו זמין כרגע · ממתין לחיבור מחדש' };

export function BrokerScannerPanel({ prioritySort = 'off', onPrioritySort, filter = 'all', onFilterChange, filterCounts, totalCount = 0, modeCounts, deliveryCounts, replyCounts, leading }: { leading?: ReactNode; prioritySort?: DiscoverySortMode; onPrioritySort?: () => void; filter?: PendingBrokerFilter | ReplyModeFilter | DeliveryFilter | ReplySignalFilter; onFilterChange?: (filter: PendingBrokerFilter | ReplyModeFilter | DeliveryFilter | ReplySignalFilter) => void; modeCounts?: Record<ReplyModeFilter, number>; replyCounts?: Record<ReplySignalFilter, number>; deliveryCounts?: Record<DeliveryFilter, number>; filterCounts?: Record<Exclude<PendingBrokerFilter, 'all'>, number>; totalCount?: number }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const openImport = () => { saveSuperAdminViewState({ section: 'import', history: 'imports', importStatus: { jobId: '*', expanded: true } }); navigate('/super-admin?section=import&history=imports'); window.setTimeout(() => window.dispatchEvent(new Event('admin-import:expand-status')), 300); };
  const gate = useSuperAdminGate();
  const status = useQuery({ queryKey: ['broker-wa-scanner', gate.uid], enabled: gate.enabled, retry: false, throwOnError: false, staleTime: 30000, gcTime: 1800000, queryFn: () => scannerCall({ action: 'status' }), refetchInterval: 30000 });
  const waiting = useQuery({ queryKey: ['broker-contact-queue', gate.uid], enabled: gate.enabled, retry: false, staleTime: 30000, queryFn: () => brokerWhatsAppRequest<{ brokers: WaitingLicense[] }>('admin-broker-contact', { action: 'list' }), refetchInterval: 60000 });
  const imports = useAdminImportJobs();
  const importProgress = importEntityProgress(imports.data);
  // A paused import shows no counter: only one that is really running or about to run.
  const importLive = (imports.data ?? []).some(j => j.status === 'running' || j.status === 'pending');
  const redCount = waiting.data ? pendingRedLicenses(waiting.data.brokers) : null;
  // Live progress of the scan running now: the Yad2 check (done out of its run), else brokers in the discovery scan right now.
  const recheck = useQuery({ queryKey: ['broker-wa-audit-sample'], enabled: gate.enabled, staleTime: 10_000,
    queryFn: async () => { const { data, error } = await (supabase.rpc as any)('get_broker_wa_audit_sample'); if (error) throw error; return (data ?? []) as { result: string | null; job_status: string }[]; },
    refetchInterval: q => ((q.state.data ?? []) as { result: string | null; job_status: string }[]).some(r => !r.result && LIVE_JOB.has(r.job_status)) ? 8000 : 60000 });
  const { user } = useAuth();
  const batchRun = useQuery({ queryKey: ['broker-whatsapp-batch', user?.id], enabled: gate.enabled, retry: false, staleTime: 30000, gcTime: 1800000, queryFn: () => brokerWhatsAppRequest<{ batch?: { status: string; done?: number; total?: number } | null }>('broker-whatsapp-worker', { action: 'batch_status' }), refetchInterval: q => (q.state.data as { batch?: { status: string } | null } | undefined)?.batch?.status === 'running' ? 4000 : 15000 });
  // Keep the query mounted during loading and unavailable states too.
  const runId = batchRun.data?.batch?.status === 'running' ? (batchRun.data.batch as { id?: string }).id ?? null : null;
  const runPersistent = useQuery({ queryKey: ['broker-whatsapp-batch-persistent', runId], enabled: !!runId, staleTime: Infinity, queryFn: async () => { const { data } = await (supabase as any).from('broker_whatsapp_batches').select('persistent').eq('id', runId).maybeSingle(); return data?.persistent === true; } });
  const recheckRows = recheck.data ?? [];
  const recheckLeft = recheckRows.filter(r => !r.result && LIVE_JOB.has(r.job_status)).length;
  const scanning = ((status.data?.overview?.rows ?? []) as { scanner_status?: string | null; source_status?: string | null }[]).filter(r => LIVE_JOB.has(r.scanner_status ?? '') || ['pending', 'running', 'retry'].includes(r.source_status ?? '')).length;
  const s = status.data?.settings;
  const [open, setOpen] = useState(() => readSuperAdminViewState().scannerExpanded ?? false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [genderSlot, setGenderSlot] = useState<HTMLDivElement | null>(null);
  useEffect(() => saveSuperAdminViewState({ scannerExpanded: open }), [open]);
  const [confirm, setConfirm] = useState<'pause' | 'resume' | 'configure' | null>(null);
  const [draft, setDraft] = useState<Partial<Record<keyof ScannerSettings, number | string>>>({});
  const value = (key: keyof ScannerSettings) => Number(draft[key] ?? s?.[key] ?? 0);
  const fieldValue = (key: keyof ScannerSettings) => String(draft[key] ?? s?.[key] ?? '');
  const validField = (key: keyof ScannerSettings, min: number, max: number) => {
    const raw = fieldValue(key).trim();
    const number = Number(raw);
    return raw !== '' && Number.isInteger(number) && number >= min && number <= max;
  };
  // Last action result stays visible on the card, not only as a passing toast.
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const report = (ok: boolean, text: string) => { setResult({ ok, text }); (ok ? toast.success : toast.error)(text); };
  const act = useMutation({ mutationFn: (body: Record<string, unknown>) => scannerCall(body), onMutate: () => setResult(null), onSuccess: (data, body) => {
    setConfirm(null);
    // Names the exact secret to fix in Lovable Cloud (never its value).
    const missing = (data as { missing?: string[] }).missing ?? [];
    if (data.ok === false) report(false, `${reasons[data.reason ?? ''] ?? brokerUserError(data.error ?? data.reason, 'הקו אינו מוכן')}${missing.length ? `: יש לבדוק ב Secrets את ${missing.join(', ')}` : ''}${body.action === 'resume' || body.action === 'test_connection' ? '; הסריקה לא הופעלה' : ''}`);
    else if (body.action === 'configure') { setDraft({}); report(true, data.resumed ? 'ההגדרות נשמרו. הסריקה פעילה' : 'ההגדרות נשמרו. ממתין לחיבור מחדש'); }
    else if (body.action === 'test_connection') report(true, s?.enabled && !s.paused ? 'החיבור תקין והקו פעיל' : 'החיבור תקין. הקו עדיין מושהה; לחצו על סמל התקע כדי להפעיל');
    else report(true, body.action === 'pause' ? 'הסריקה הושהתה' : 'הסריקה פעילה');
    void qc.invalidateQueries({ queryKey: ['broker-wa-scanner'] });
    void qc.invalidateQueries({ queryKey: ['broker-wa-scanner-job'] });
  }, onError: (e: Error) => report(false, e.message) });
  if (status.isLoading) return <div className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" aria-label="טוען קו סריקה" /><BulkBrokerRegistryRecheck onProgress={() => undefined} /></div>;
  if (!s) return <div role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><span>מצב קו הסריקה אינו זמין זמנית. התור לא השתנה.</span><Button variant="ghost" size="icon" aria-label="רענון מצב קו הסריקה" title="רענון מצב קו הסריקה" disabled={status.isFetching} onClick={() => void status.refetch()}><RefreshCw className={`h-4 w-4 ${status.isFetching ? 'animate-spin' : ''}`} /></Button><BulkBrokerRegistryRecheck onProgress={() => undefined} /></div>;
  // Title above its field; each field is only as wide as its largest value (chars), so all fit in one row with the save button.
  const field = (key: keyof ScannerSettings, label: string, min: number, max: number, chars: number, hint?: string) => <label className="flex min-w-0 flex-col items-start gap-0.5 text-[11px] leading-tight text-muted-foreground" title={hint}><span className="whitespace-nowrap">{label}</span><Input aria-label={hint ?? label} type="number" inputMode="numeric" min={min} max={max} style={{ width: `calc(${chars}ch + 1.25rem)` }} className="h-8 px-2 text-center text-sm tabular-nums text-foreground [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" value={fieldValue(key)} onChange={e => setDraft(d => ({ ...d, [key]: e.target.value }))} /></label>;
  const active = s.enabled && !s.paused;
  const ready = !!(s.connected && s.webhook_ready && status.data?.credentials_ready);
  const w = scannerWorkerState(s);
  const stateText = active ? 'הסריקה פעילה' : ready ? 'הקו מחובר והסריקה מושהית' : 'הסריקה עצורה';
  const conflict = s.pause_reason === 'scanner_phone_is_broker_contact' ? status.data?.phone_conflict ?? null : null;
  const settingsValid = validField('daily_cap', 1, 500) && validField('max_outstanding', 1, 5) && validField('jitter_min_seconds', 45, 600) && validField('jitter_max_seconds', 45, 600) && validField('error_threshold', 1, 5) && value('jitter_max_seconds') >= value('jitter_min_seconds');
  // One status line: the state, why it stopped, and a button that reconnects and goes on from the same point.
  const reasonText = s.pause_reason ? reasons[s.pause_reason] ?? scannerFailureReason(s.pause_reason) ?? 'הקו הושהה בעקבות תקלה' : scannerDelayReason({ ...s, used_today: status.data?.used_today ?? 0, outstanding_until: status.data?.outstanding_until });
  const statusParts = [...new Set([active && ready ? 'הסריקה פעילה' : !status.data?.credentials_ready ? 'חסרים פרטי קו' : w !== 'connected' ? workerStateLabels[w] : stateText, reasonText].filter(Boolean) as string[])];
  const canReconnect = !(active && ready) && s.pause_reason !== 'scanner_phone_is_broker_contact' && !!status.data?.credentials_ready;
  // Only the numbers of what runs now: the Yad2 check, else the discovery run, else brokers in the scan right now.
  // The run started from "הוספת מתווכים לסריקה": the worker's batch, shared with that row's own status query.
  // The persistent discovery batch keeps scanning every imported broker in the background (like the import): it is not a run started now.
  const run = runId && runPersistent.data === false ? batchRun.data!.batch! : null;
  const bp = run ? { done: run.done ?? 0, total: run.total ?? 0 } : status.data?.batch_progress;
  const batchLive = !!bp && bp.total > 0 && bp.done < bp.total;
  // Only the run started from this menu (the Yad2 check, else the discovery batch); the import scan's totals belong to the import.
  const liveCount = recheckLeft > 0 ? `${recheckRows.length - recheckLeft}/${recheckRows.length}` : batchLive ? `${bp!.done}/${bp!.total}` : null;
  // The WhatsApp mark (plus, an X while the menu is open) always shows; while a run goes, its count with a glow wave stands beside it.
  const running = [
    recheckLeft > 0 && { key: 'yad2', title: 'בדיקה ועדכון ביד 2', text: `נבדקו ${recheckRows.length - recheckLeft} מתוך ${recheckRows.length}` },
    (batchLive || scanning > 0) && { key: 'scan', title: 'סריקת מספרי וואטסאפ', text: batchLive ? `נסרקו ${bp!.done} מתוך ${bp!.total}` : `${scanning} בסריקה עכשיו` },
    importProgress && { key: 'import', title: 'ייבוא מתווכים ויזמים', text: `${importProgress.done} מתוך ${importProgress.total}` },
  ].filter(Boolean) as { key: string; title: string; text: string }[];
  const disconnected = !ready || !active;
  return <section dir="rtl" data-scanner-open={open || undefined} className="space-y-2 rounded-md bg-muted/40 px-2 pt-2 pb-1" aria-label="קו סריקת WhatsApp ייעודי">
    <div className="-mt-2 flex flex-nowrap items-center gap-1 overflow-x-auto pt-2 text-sm">
      {leading}
      <ManualPendingOffice />
      <BrokerInviteBatchMenu />
      <div className="ms-auto flex shrink-0 items-center gap-1">
        {/* The plus opens the scanner menu below; stopped, it becomes the unplugged icon that reconnects. */}
        <span className="inline-flex items-center gap-1">
          {disconnected && !act.isPending ? <Button size="icon" variant="ghost" className="h-8 w-7" aria-label="הקו מנותק. לחיצה מחברת מחדש וממשיכה מאותה נקודה" title="הקו מנותק. לחיצה מחברת מחדש וממשיכה מאותה נקודה" onClick={() => act.mutate({ action: 'resume' })}><Unplug className="h-4 w-4 text-destructive" /></Button>
            : <Button size="icon" variant="ghost" className="h-8 w-7" aria-expanded={open} aria-label={open ? 'סגירת תפריט סריקת וואטסאפ' : 'פתיחת תפריט סריקת וואטסאפ'} title="סריקת וואטסאפ" disabled={act.isPending} onClick={() => setOpen(o => !o)}>{act.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <WhatsAppPlusIcon className="h-5 w-5" open={open} />}</Button>}
          {liveCount && <button type="button" dir="ltr" className="text-live-wave shrink-0 whitespace-nowrap tabular-nums text-xs font-semibold text-success" aria-expanded={open} title="הפעולה שרצה עכשיו. לחיצה לפרטים" onClick={() => setOpen(o => !o)}>{liveCount}</button>}
        </span>
        {/* Hidden while nothing waits for license verification. */}
        {redCount !== 0 && <span className="inline-flex items-center gap-0 [&>button]:h-8 [&>button]:w-7"><BulkBrokerRegistryRecheck onProgress={() => undefined} extra={<div className="flex items-center gap-2 rounded-md bg-muted/50 px-2 py-1 text-sm"><span className="flex-1">התאמת מגדר אוטומטית</span><BrokerGenderSort missing={filterCounts?.gender} onShowMissing={onFilterChange ? () => onFilterChange('gender') : undefined} /></div>} /><span role="status" className="tabular-nums text-xs text-muted-foreground" dir="ltr" title="ממתינים לאימות רישיון, מגן אדום">{redCount ?? '…'}</span></span>}
        <span className="inline-flex items-center gap-0"><Button size="icon" variant="ghost" className="h-8 w-7" aria-label="פתיחת כרטיס הייבוא" title="איתור וייבוא מתווכים ויזמים" onClick={openImport}><ScanSearch className={`h-4 w-4 ${importProgress && importLive ? 'text-primary' : ''}`} /></Button>{importProgress && importLive && <span role="status" dir="ltr" className="text-live-wave text-xs font-semibold tabular-nums text-success" title="מתווכים ויזמים שעובדו מתוך תהליך הייבוא">{importProgress.done}/{importProgress.total}</span>}</span>
        <span data-users-archive-slot className="contents" />
        {onFilterChange ? <DropdownMenu dir="rtl"><DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className={`h-8 w-7 ${filter !== 'all' ? 'text-primary' : 'text-muted-foreground'}`} aria-label="סינון ומיון ממתינים" title="סינון ומיון ממתינים"><ArrowDownWideNarrow className="h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end" collisionPadding={8} className="max-w-[calc(100vw-1rem)] max-h-[calc(var(--radix-dropdown-menu-content-available-height)_-_8px)] overflow-y-auto overscroll-contain"><DropdownMenuRadioGroup value={filter} onValueChange={value => onFilterChange(value as PendingBrokerFilter | ReplyModeFilter | DeliveryFilter | ReplySignalFilter)}><DropdownMenuRadioItem value="all"><Users className="me-2 h-4 w-4 shrink-0" />כל החשבונות ({totalCount})</DropdownMenuRadioItem><DropdownMenuSeparator />{pendingBrokerOptions.map(([key, label]) => { return <DropdownMenuRadioItem key={key} value={key}><PendingBrokerFilterIcon filter={key} />{label} ({filterCounts?.[key] ?? 0})</DropdownMenuRadioItem>; })}{modeCounts && <><DropdownMenuSeparator /><DropdownMenuLabel className="text-xs text-muted-foreground">מצב מענה</DropdownMenuLabel>{replyModeOptions.map(([key, label]) => <DropdownMenuRadioItem key={key} value={key}><Bot className={`me-2 h-4 w-4 shrink-0 ${key.startsWith('mode_auto') ? 'text-success' : key.startsWith('mode_semi') ? 'text-orange-500' : 'text-muted-foreground'}`} />{label} ({modeCounts[key] ?? 0})</DropdownMenuRadioItem>)}</>}{deliveryCounts && <><DropdownMenuSeparator /><DropdownMenuLabel className="text-xs text-muted-foreground">סטטוס ההודעה</DropdownMenuLabel>{deliveryOptions.map(([key, label]) => <DropdownMenuRadioItem key={key} value={key}><span className="me-2 inline-flex h-4 w-4 shrink-0 items-center justify-center [&_svg]:h-4 [&_svg]:w-4"><Ticks status={key === 'delivery_read' ? 'read' : key === 'delivery_delivered' ? 'delivered' : key === 'delivery_failed' ? 'failed' : 'sent'} /></span>{label} ({deliveryCounts[key] ?? 0})</DropdownMenuRadioItem>)}</>}{replyCounts && <><DropdownMenuSeparator /><DropdownMenuLabel className="text-xs text-muted-foreground">תגובות לפנייה</DropdownMenuLabel>{replySignalOptions.map(([key, label]) => <DropdownMenuRadioItem key={key} value={key}>{key === 'reply_positive' ? <ThumbsUp className="me-2 h-4 w-4 shrink-0 text-success" /> : key === 'reply_negative' ? <ThumbsDown className="me-2 h-4 w-4 shrink-0 text-destructive" /> : <MessagesSquare className="me-2 h-4 w-4 shrink-0 text-primary" />}{label} ({replyCounts[key] ?? 0})</DropdownMenuRadioItem>)}</>}</DropdownMenuRadioGroup></DropdownMenuContent></DropdownMenu> : onPrioritySort && <Button size="icon" variant="ghost" className="h-8 w-7" aria-label="מיון ממתינים" onClick={onPrioritySort}><ArrowDownWideNarrow className="h-4 w-4" /></Button>}
      </div>
    </div>
    {/* In-page panels (the invitation funnel) open here, under the toolbar, instead of a popup. */}
    <div id="scanner-inline-panel" className="empty:hidden" />
    <div ref={setGenderSlot} className="empty:hidden" />
    {/* No status line: the plus in the bar is green while scanning and becomes the unplugged icon (reconnect) when stopped. */}
    {result && (result.ok || !open) && <p role="status" aria-live="polite" className={`text-xs ${result.ok ? 'text-lead-whatsapp' : 'text-destructive'}`}>{result.text}</p>}
    <ScannerActionConfirm open={confirm !== null} onOpenChange={value => { if (!value) setConfirm(null); }} title={confirm === 'pause' ? 'השהיית קו הסריקה' : confirm === 'configure' ? 'שמירת הגדרות הקו' : 'חיבור והפעלת קו הסריקה'} description={confirm === 'pause' ? 'להשהות את הקו? המשימות יישמרו וימשיכו לאחר הפעלה מחדש.' : confirm === 'configure' ? 'לשמור את ההגדרות ולחדש אוטומטית את הסריקה?' : `להפעיל את הקו עם מכסה של ${s.daily_cap} פניות ביום? הפניות הממתינות ימשיכו ברקע.`} confirmLabel={confirm === 'pause' ? 'השהיית הסריקה' : confirm === 'configure' ? 'שמירת ההגדרות' : 'הפעלת הסריקה'} pending={act.isPending} onConfirm={() => { if (confirm) act.mutate(confirm === 'configure' ? { action: confirm, daily_cap: value('daily_cap'), jitter_min_seconds: value('jitter_min_seconds'), jitter_max_seconds: value('jitter_max_seconds'), error_threshold: value('error_threshold'), max_outstanding: value('max_outstanding') } : { action: confirm }); }} />
    {open && <div className="space-y-2 border-t pt-2">
      <div role="status" aria-live="polite" className="space-y-1">
        {running.length ? running.map(r => <p key={r.key} className="flex items-center gap-1.5 text-sm"><Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-lead-whatsapp" /><b>{r.title}</b><span className="text-muted-foreground">{r.text}</span></p>)
          : <p className="text-sm text-muted-foreground">אין פעולות שרצות כרגע</p>}
        <p className={`text-xs ${active && ready ? 'text-lead-whatsapp' : 'text-muted-foreground'}`}>{statusParts.join(' · ')}</p>
      </div>
      <BulkBrokerWhatsAppScan asRow scanActive={active} />
      {s.pause_reason === 'scanner_phone_is_broker_contact' && !conflict && !status.isFetching && <div className="flex flex-wrap items-center gap-2 rounded-md bg-background/60 p-2 text-sm"><span>המספר של הקו כבר לא רשום אצל אף מתווך. אפשר לחבר את הקו מחדש.</span><Button size="sm" className="btn-green-3d" disabled={act.isPending} onClick={() => act.mutate({ action: 'resume' })}>{act.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'חיבור הקו מחדש'}</Button></div>}
      {conflict && <ScannerNumberConflict conflict={conflict} phone={s.scanner_phone ?? ''} onCleared={() => { void qc.invalidateQueries({ queryKey: ['broker-wa-scanner'] }); act.mutate({ action: 'resume' }); }} />}
      {status.error && <p className="text-xs text-muted-foreground">רענון המצב נכשל זמנית. מוצג המצב האחרון שנקרא; התור לא השתנה.</p>}
      <button type="button" aria-expanded={settingsOpen} onClick={() => setSettingsOpen(v => !v)} className="flex w-full items-center gap-1.5 rounded-md py-1 text-start text-sm font-semibold"><Settings2 className="h-4 w-4 shrink-0 text-muted-foreground" /><span className="min-w-0">הגדרות שליחה בקו הסריקה{s.scanner_phone ? <> <span dir="ltr" className="tabular-nums">{formatPhoneDisplay(s.scanner_phone)}</span></> : null}</span><ChevronDown className={`ms-auto h-4 w-4 transition-transform ${settingsOpen ? 'rotate-180' : ''}`} /></button>
      {settingsOpen && <>
        <p className="text-xs text-muted-foreground">חלות רק על קו הסריקה. הוואטסאפ של ריטה נשלח לפי המגבלות של Meta.</p>
        <div className="flex flex-nowrap items-end gap-1.5">
          {field('daily_cap','מכסה יומית',1,500,3)}{field('max_outstanding','במקביל',1,5,1,'פניות במקביל')}{field('jitter_min_seconds','השהיה מ',45,600,3,'השהיה מינימלית בשניות')}{field('jitter_max_seconds','עד (שנ׳)',45,600,3,'השהיה מקסימלית בשניות')}{field('error_threshold','שגיאות לעצירה',1,5,1,'עצירה אחרי מספר שגיאות')}
          <Button size="sm" className="ms-auto h-8 shrink-0 bg-success px-3 text-success-foreground hover:bg-success/90" disabled={act.isPending || !settingsValid} onClick={() => setConfirm('configure')}>שמירה</Button>
        </div>
      </>}
      <BrokerWaAudit scannerPhone={s.scanner_phone ? formatPhoneDisplay(s.scanner_phone) : null} scannerActive={!!active && !!ready} blockedReason={active && ready ? null : s.pause_reason === 'scanner_phone_is_broker_contact' ? 'הקו מושהה כי המספר שלו נשמר אצל מתווך. מסירים את המספר מהכרטיס או מחברים מחדש למעלה, והדגימה תיפתח.' : 'הדגימה נפתחת רק כשקו הסריקה מחובר ופעיל.'} />
    </div>}
  </section>;
}

/** The scanner line's own number sits on a broker card: name the card and clear it after an inline confirmation. */
function ScannerNumberConflict({ conflict, phone, onCleared }: { conflict: { broker_id: string; name: string | null; source: string | null }; phone: string; onCleared: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const clear = useMutation({
    mutationFn: () => brokerWhatsAppRequest<{ ok?: boolean; error?: string }>('broker-whatsapp-worker', { action: 'save_contact', broker_id: conflict.broker_id, phone: '' }),
    onSuccess: data => { if (data.error) { toast.error(data.error); return; } toast.success('המספר הוסר מהכרטיס. הסריקה ממשיכה'); setConfirming(false); onCleared(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const who = conflict.name || 'מתווך ללא שם';
  const how = conflict.source === 'manual' ? 'הוזן ידנית' : conflict.source === 'profile' ? 'נלקח מהפרופיל בזמן שליחת הזמנה' : 'נשמר מתשובה של יד2';
  return <div className="space-y-2 rounded-md bg-background/60 p-2 text-sm">
    <p>המספר <span dir="ltr" className="tabular-nums">{formatPhoneDisplay(phone)}</span> רשום בכרטיס של <b>{who}</b> ({how}). זה המספר שלנו ולא של המתווך, ולכן הסריקה עצרה.</p>
    {!confirming ? <Button size="sm" variant="outline" onClick={() => setConfirming(true)}>להסרת המספר מהכרטיס</Button>
      : <div className="flex flex-wrap items-center gap-2"><span>להסיר את המספר מהכרטיס של {who} ולהמשיך את הסריקה?</span><Button size="sm" className="btn-green-3d" disabled={clear.isPending} onClick={() => clear.mutate()}>{clear.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'הסרה של מספר 1 והמשך'}</Button><Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>ביטול</Button></div>}
  </div>;
}

/** The WhatsApp bubble outline with a plus in place of the handset; turns into an X while the menu is open. */
function WhatsAppPlusIcon({ className, open }: { className?: string; open?: boolean }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
    <path d="M3.5 20.5l1.3-4.1A8.6 8.6 0 1 1 8 19.4z" />
    <g className="origin-center transition-transform" style={{ transformBox: 'fill-box', transform: open ? 'rotate(45deg)' : undefined }}><path d="M12 8.6v6.8M8.6 12h6.8" /></g>
  </svg>;
}
