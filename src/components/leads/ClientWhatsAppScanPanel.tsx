import { scanFailureReason } from '@/lib/scanFailureReason';
import { BrandIcon } from '@/components/BrandIcon';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { CalendarClock, Check, Lightbulb, ListChecks, Loader2, ScanSearch, X } from 'lucide-react';
import { HandSignature } from '@/components/icons/HandSignature';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { WHATSAPP_SCAN_RANGES, storedWhatsappTasksSchema, type WhatsAppScanRange, type WhatsAppScanTask } from '@/lib/clientWhatsAppScan';
import { approveClientWhatsAppScanTask, dismissClientWhatsAppScanTask, getClientScanDraftChat, startClientWhatsAppScan } from '@/lib/clientWhatsAppScan.functions';
import { CampaignReplyDrafts } from '@/components/inbox/CampaignReplyDrafts';
import type { RitaMode } from '@/lib/ritaMode';
import { useLocation, useNavigate } from '@/lib/router-compat';
import { toast } from 'sonner';
import { getPersonalWaAccounts } from '@/lib/personalWhatsAppAccounts.functions';
import { usePersonalWhatsAppSetup } from '@/components/profile/PersonalWhatsAppSubscriptionCard';

export type ClientWhatsAppScan = {
  id: string;
  status: 'processing' | 'completed' | 'failed';
  range_days: number | null;
  range_start: string | null;
  range_end: string;
  imported_count: number;
  message_count: number;
  summary: string;
  tasks: WhatsAppScanTask[];
  tip: string;
  error: string | null;
  created_at: string;
};

export function parseScan(row: Record<string, unknown>): ClientWhatsAppScan {
  const tasks = storedWhatsappTasksSchema.safeParse(row['tasks']);
  return {
    id: String(row['id']),
    status: row['status'] === 'failed' || row['status'] === 'processing' ? row['status'] : 'completed',
    range_days: typeof row['range_days'] === 'number' ? row['range_days'] : null,
    range_start: typeof row['range_start'] === 'string' ? row['range_start'] : null,
    range_end: String(row['range_end']),
    imported_count: Number(row['imported_count'] ?? 0),
    message_count: Number(row['message_count'] ?? 0),
    summary: String(row['summary'] ?? ''),
    tasks: tasks.success ? tasks.data : [],
    tip: String(row['tip'] ?? ''),
    error: typeof row['error'] === 'string' ? row['error'] : null,
    created_at: String(row['created_at']),
  };
}

function rangeLabel(scan: ClientWhatsAppScan) {
  return scan.range_days === null ? 'כל ההיסטוריה הזמינה' : WHATSAPP_SCAN_RANGES.find(item => item.days === scan.range_days)?.label ?? `${scan.range_days} ימים`;
}

export function ClientWhatsAppScanPanel({
  leadId,
  workspaceId,
  fullName,
  phone,
  ritaMode,
  onClose,
}: {
  leadId: string;
  workspaceId: string;
  fullName: string;
  phone: string | null;
  ritaMode: RitaMode;
  onRitaModeChange?: (mode: RitaMode) => void | Promise<void>;
  onClose: () => void;
}) {
  const [rangeChoice, setRangeChoice] = useState<WhatsAppScanRange | null>(null);
  const [running, setRunning] = useState(false);
  const [savingTask, setSavingTask] = useState<string | null>(null);
  const [selectedScanId, setSelectedScanId] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const startScan = useServerFn(startClientWhatsAppScan);
  const approveTask = useServerFn(approveClientWhatsAppScanTask);
  const dismissTask = useServerFn(dismissClientWhatsAppScanTask);
  const [confirmDismiss, setConfirmDismiss] = useState<string | null>(null);
  const [dismissing, setDismissing] = useState<string | null>(null);
  const readAccounts = useServerFn(getPersonalWaAccounts);
  const readDraftChat = useServerFn(getClientScanDraftChat);
  const draftQuery = useQuery({ queryKey: ['client-scan-draft', leadId, workspaceId], queryFn: () => readDraftChat({ data: { leadId, workspaceId } }), enabled: ritaMode !== 'off', retry: false });
  const accountsQuery = useQuery({ queryKey: ['personal-wa-accounts', workspaceId], queryFn: () => readAccounts() });
  const accounts = accountsQuery.data ?? [];
  const primary = accounts.find(account => !account.secondary);
  const resolvedAccountId = primary?.id ?? accounts[0]?.id ?? null;
  const selectedAccount = accounts.find(account => account.id === resolvedAccountId);
  const setup = usePersonalWhatsAppSetup(selectedAccount?.secondary ? selectedAccount.id : undefined);
  const navigate = useNavigate();
  const location = useLocation();
  const queryKey = ['lead-whatsapp-scans', leadId, workspaceId];
  const scansQuery = useQuery({
    queryKey,
    queryFn: async () => {
      const { data, error } = await supabase.from('lead_whatsapp_scans').select('*').eq('lead_id', leadId).eq('workspace_owner_id', workspaceId).order('created_at', { ascending: false }).limit(10);
      if (error) throw error;
      return (data ?? []).map(row => parseScan(row as unknown as Record<string, unknown>));
    },
    refetchInterval: query => query.state.data?.some(scan => scan.status === 'processing') ? 3000 : false,
  });
  const scans = scansQuery.data ?? [];
  // After a first scan, the natural next one picks up where it ended.
  const hasCompletedScan = scans.some(scan => scan.status === 'completed');
  const range: WhatsAppScanRange = rangeChoice ?? (hasCompletedScan ? 'since_last' : '7');
  const rangeText = WHATSAPP_SCAN_RANGES.find(item => item.value === range)?.label ?? '';
  const selected = scans.find(scan => scan.id === selectedScanId) ?? scans[0] ?? null;

  const run = async () => {
    if (!phone) {
      toast.error('ללקוח חסר מספר וואטסאפ. עדכנו את המספר בכרטיס לפני הסריקה');
      return;
    }
    setRunning(true);
    try {
      const result = await startScan({ data: { leadId, workspaceId, accountId: resolvedAccountId ?? undefined, range, requestId: crypto.randomUUID(), draftReply: ritaMode !== 'off' } });
      const parsed = parseScan(result as unknown as Record<string, unknown>);
      setSelectedScanId(parsed.id);
      await queryClient.invalidateQueries({ queryKey });
      await queryClient.invalidateQueries({ queryKey: ['client-scan-draft', leadId, workspaceId] });
      if (parsed.status === 'completed') toast.success(`הסריקה הושלמה. נותחו ${parsed.message_count} הודעות`);
    } catch (error) {
      toast.error(scanFailureReason(error instanceof Error ? error.message : null));
      await queryClient.invalidateQueries({ queryKey });
    } finally {
      setRunning(false);
    }
  };

  const saveTask = async (task: WhatsAppScanTask) => {
    if (!selected || task.status === 'saved') return;
    setSavingTask(task.id);
    try {
      await approveTask({ data: { scanId: selected.id, taskId: task.id } });
      await queryClient.invalidateQueries({ queryKey });
      await queryClient.invalidateQueries({ queryKey: ['command-center-tasks'] });
      await queryClient.invalidateQueries({ queryKey: ['smart-timeline'] });
      toast.success('המשימה נשמרה בכרטיס הלקוח');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'שמירת המשימה נכשלה');
    } finally {
      setSavingTask(null);
    }
  };

  const removeTask = async (task: WhatsAppScanTask) => {
    if (!selected) return;
    setDismissing(task.id);
    try {
      await dismissTask({ data: { scanId: selected.id, taskId: task.id } });
      setConfirmDismiss(null);
      await queryClient.invalidateQueries({ queryKey });
      toast.success('ההמלצה נמחקה');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'מחיקת ההמלצה נכשלה');
    } finally {
      setDismissing(null);
    }
  };

  const openRelevantAction = (task: WhatsAppScanTask) => {
    const returnTo = `${location.pathname}${location.search}`;
    if (task.action_type === 'signature') {
      navigate(`/signatures?lead=${encodeURIComponent(leadId)}`, { state: { returnTo } });
      return;
    }
    if (task.action_type === 'meeting') {
      navigate(`/command-center?tab=tours&lead=${encodeURIComponent(leadId)}`, { state: { returnTo } });
      return;
    }
    if (task.scheduled_item_id) {
      navigate(`/command-center?tab=tasks&focus=${encodeURIComponent(task.scheduled_item_id)}`, { state: { returnTo } });
    }
  };

  return (
    <Card dir="rtl" className="relative border-primary/20 shadow-none">
      <Button type="button" variant="ghost" size="icon" data-inline-close className="absolute left-2 top-2 z-10" aria-label="סגירת סריקת וואטסאפ" title="סגירה" onClick={onClose}><X className="h-5 w-5" /></Button>
      <CardContent className="space-y-5 p-4 sm:p-5">
        {/* Council decision (docs/council/whatsapp-scan.md): one sentence says what happens and what comes back,
            and the only choice, the range, is the bold word inside it. The account is the main personal WhatsApp. */}
        <p className="text-base leading-7 text-foreground">
          ריטה תסרוק את הוואטסאפ עם {fullName || 'הלקוח'}{' '}
          <DropdownMenu dir="rtl">
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label="בחירת טווח הסריקה" className="inline font-bold text-foreground underline decoration-dotted decoration-2 underline-offset-4 hover:text-primary">{range === 'since_last' ? rangeText : `מ${rangeText}`}</button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="min-w-52">
              {WHATSAPP_SCAN_RANGES.filter(item => item.value !== 'since_last' || hasCompletedScan).map(item => <DropdownMenuItem key={item.value} onSelect={() => setRangeChoice(item.value)} className={cn('text-base', item.value === range && 'font-bold')}>{item.label}</DropdownMenuItem>)}
            </DropdownMenuContent>
          </DropdownMenu>
          {' '}ותחזיר סיכום מצב והמלצה לצעד הבא.
        </p>
        <Button type="button" variant="success" size="lg" className="w-full text-base" disabled={running || !phone} onClick={() => void run()}>
          {running ? <Loader2 className="h-5 w-5 animate-spin" /> : <BrandIcon name="whatsapp" className="h-5 w-5 text-white" />}
          {running ? 'סורקת ומנתחת את השיחה' : 'סרוק עכשיו'}
        </Button>
        {!phone && <p role="alert" className="text-base text-destructive">יש להוסיף מספר וואטסאפ ללקוח לפני הסריקה.</p>}
        {range === 'all' && <p className="text-sm text-muted-foreground">עד 1,000 ההודעות האחרונות שהוואטסאפ האישי מספק.</p>}

        {/* The automation mode is set only in the card's automation tool, never twice. */}

        {scansQuery.isLoading && <div className="flex items-center gap-2 text-base text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" />טוען סריקות שמורות</div>}
        {selected?.status === 'processing' && <div role="status" className="flex items-center gap-2 rounded-lg bg-muted p-3 text-base"><Loader2 className="h-5 w-5 animate-spin" />הסריקה בעיצומה. התוצאה תופיע כאן כשתהיה מוכנה.</div>}
        {/* A failure shows only right after the scan that failed, never an old one left in the history. */}
        {selected?.status === 'failed' && Date.now() - new Date(selected.created_at).getTime() < 10 * 60_000 && <div role="alert" className="rounded-lg bg-amber-500/10 p-3 text-base">{scanFailureReason(selected.error)}</div>}
        {selected?.status === 'completed' && (
          <div className="space-y-5" aria-live="polite">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
              <div>
                <h3 className="text-lg font-bold">תוצאות הסריקה</h3>
                <p className="text-base text-muted-foreground">{rangeLabel(selected)} · {new Intl.DateTimeFormat('he-IL', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(selected.created_at))}</p>
              </div>
              <div className="rounded-lg bg-muted px-3 py-2 text-base font-medium">יובאו {selected.imported_count} · נותחו {selected.message_count}</div>
            </div>
            {selected.imported_count > selected.message_count && <p className="text-base text-muted-foreground">הניתוח כולל את ההודעות האחרונות בטווח. כל ההודעות שיובאו נשמרו ושויכו ללקוח.</p>}

            {ritaMode !== 'off' && draftQuery.data && (
              <section aria-labelledby="scan-draft-title" className="space-y-2">
                <h3 id="scan-draft-title" className="text-base font-bold">טיוטה לשליחה ללקוח</h3>
                <CampaignReplyDrafts instance={draftQuery.data.instance} chat={draftQuery.data.chat} batch={`scan:${leadId}`} />
              </section>
            )}

            <section aria-labelledby="scan-summary-title" className="space-y-2">
              <h3 id="scan-summary-title" className="flex items-center gap-2 text-base font-bold"><ScanSearch className="h-5 w-5 text-primary" />תקציר השיחה</h3>
              <p className="whitespace-pre-wrap text-base leading-7 text-foreground">{selected.summary}</p>
            </section>

            <section aria-labelledby="scan-tasks-title" className="space-y-3">
              <h3 id="scan-tasks-title" className="flex items-center gap-2 text-base font-bold"><ListChecks className="h-5 w-5 text-lead-task" />משימות לפעולה</h3>
              {selected.tasks.length === 0 ? <p className="text-base text-muted-foreground">לא זוהתה התחייבות או פעולה שדורשת משימה.</p> : (
                <div className="space-y-3">
                  {selected.tasks.map(task => (
                    <div key={task.id} className="relative rounded-xl border border-border bg-card p-3 pl-11">
                      {/* Removing a suggestion: the X in the top left corner, then a final confirmation inside the card. */}
                      <button type="button" aria-label={`מחיקת ההמלצה: ${task.title}`} title="מחיקת ההמלצה" onClick={() => setConfirmDismiss(current => current === task.id ? null : task.id)} className="absolute left-2 top-2 inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive"><X className="h-4 w-4" /></button>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-base font-semibold leading-6">{task.title}</p>
                          {task.due_at && <p className="mt-1 flex items-center gap-1.5 text-base text-muted-foreground"><CalendarClock className="h-4 w-4" />{new Intl.DateTimeFormat('he-IL', { dateStyle: 'full', timeStyle: 'short' }).format(new Date(task.due_at))}</p>}
                        </div>
                        {task.status === 'saved' && <span className="flex shrink-0 items-center gap-1 text-base font-medium text-success"><Check className="h-4 w-4" />נשמרה</span>}
                      </div>
                      {confirmDismiss === task.id && <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-2">
                        <span className="flex-1 text-sm font-medium">למחוק את ההמלצה הזאת?</span>
                        <Button type="button" variant="outline" size="sm" onClick={() => setConfirmDismiss(null)}>ביטול</Button>
                        <Button type="button" variant="success" size="sm" disabled={dismissing === task.id} onClick={() => void removeTask(task)}>{dismissing === task.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}כן, למחוק</Button>
                      </div>}
                      {task.evidence && <blockquote className="mt-2 border-r-2 border-muted-foreground/30 pr-3 text-base leading-6 text-muted-foreground">מתוך השיחה: {task.evidence}</blockquote>}
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button type="button" variant={task.status === 'saved' ? 'outline' : 'success'} size="sm" disabled={task.status === 'saved' || savingTask === task.id} onClick={() => void saveTask(task)}>
                          {savingTask === task.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                          {task.status === 'saved' ? 'המשימה נשמרה' : 'אשר ושמור משימה'}
                        </Button>
                        {(task.status === 'saved' || task.action_type === 'signature' || task.action_type === 'meeting') && <Button type="button" variant="outline" size="sm" onClick={() => openRelevantAction(task)}>{task.action_type === 'signature' ? <HandSignature className="h-4 w-4" /> : <CalendarClock className="h-4 w-4" />}{task.action_type === 'signature' ? 'פתח חתימה דיגיטלית' : task.action_type === 'meeting' ? 'פתח סיורים' : 'פתח במשימות'}</Button>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section aria-labelledby="scan-tip-title" className="rounded-xl bg-primary/5 p-4">
              <h3 id="scan-tip-title" className="flex items-center gap-2 text-base font-bold"><Lightbulb className="h-5 w-5 text-primary" />טיפ למתווך</h3>
              <p className="mt-2 text-base leading-7">{selected.tip}</p>
            </section>
          </div>
        )}

        {scans.length > 1 && <details className="rounded-lg border border-border p-3"><summary className="cursor-pointer text-base font-medium">סריקות קודמות</summary><div className="mt-3 space-y-2">{scans.slice(1).map(scan => <button key={scan.id} type="button" onClick={() => setSelectedScanId(scan.id)} className="flex w-full items-center justify-between rounded-md px-2 py-2 text-right text-base hover:bg-muted"><span>{rangeLabel(scan)}</span><span className="text-muted-foreground">{new Intl.DateTimeFormat('he-IL', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(scan.created_at))}</span></button>)}</div></details>}
      </CardContent>
    </Card>
  );
}
