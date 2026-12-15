import { scanFailureReason } from '@/lib/scanFailureReason';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { CalendarClock, Check, FileSignature, Lightbulb, ListChecks, Loader2, Play, ScanSearch, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { RitaModeSelector } from '@/components/RitaModeSelector';
import { WHATSAPP_SCAN_RANGES, storedWhatsappTasksSchema, type WhatsAppScanRange, type WhatsAppScanTask } from '@/lib/clientWhatsAppScan';
import { approveClientWhatsAppScanTask, getClientScanDraftChat, startClientWhatsAppScan } from '@/lib/clientWhatsAppScan.functions';
import { CampaignReplyDrafts } from '@/components/inbox/CampaignReplyDrafts';
import type { RitaMode } from '@/lib/ritaMode';
import { useLocation, useNavigate } from '@/lib/router-compat';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { getPersonalWaAccounts } from '@/lib/personalWhatsAppAccounts.functions';
import { PersonalWaAccountSelector } from '@/components/campaigns/PersonalWaAccountSelector';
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

const SCAN_RITA_HINTS: Record<RitaMode, string> = {
  off: 'מענה אוטומטי כבוי',
  semi: 'מענה חצי אוטומטי. הודעות יישלחו רק לאחר אישורך',
  autopilot: 'מענה אוטומטי מלא מופעל',
};

function rangeLabel(scan: ClientWhatsAppScan) {
  return scan.range_days === null ? 'כל ההיסטוריה הזמינה' : WHATSAPP_SCAN_RANGES.find(item => item.days === scan.range_days)?.label ?? `${scan.range_days} ימים`;
}

export function ClientWhatsAppScanPanel({
  leadId,
  workspaceId,
  fullName,
  phone,
  ritaMode,
  onRitaModeChange,
  onClose,
}: {
  leadId: string;
  workspaceId: string;
  fullName: string;
  phone: string | null;
  ritaMode: RitaMode;
  onRitaModeChange: (mode: RitaMode) => void | Promise<void>;
  onClose: () => void;
}) {
  const [range, setRange] = useState<WhatsAppScanRange>('7');
  const [running, setRunning] = useState(false);
  const [savingTask, setSavingTask] = useState<string | null>(null);
  const [selectedScanId, setSelectedScanId] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const startScan = useServerFn(startClientWhatsAppScan);
  const approveTask = useServerFn(approveClientWhatsAppScanTask);
  const readAccounts = useServerFn(getPersonalWaAccounts);
  const readDraftChat = useServerFn(getClientScanDraftChat);
  const draftQuery = useQuery({ queryKey: ['client-scan-draft', leadId, workspaceId], queryFn: () => readDraftChat({ data: { leadId, workspaceId } }), enabled: ritaMode !== 'off', retry: false });
  const accountsQuery = useQuery({ queryKey: ['personal-wa-accounts', workspaceId], queryFn: () => readAccounts() });
  const [accountId, setAccountId] = useState<string | null>(null);
  const accounts = accountsQuery.data ?? [];
  const primary = accounts.find(account => !account.secondary);
  const resolvedAccountId = accountId ?? primary?.id ?? null;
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
        <div className="flex items-start gap-3 pl-8 [.crm-tool-panel-body_&]:pl-0">
          <div data-panel-icon className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><ScanSearch className="h-5 w-5" /></div>
          <div className="min-w-0">
            <h2 className="text-lg font-bold">סריקת וואטסאפ מול {fullName || 'הלקוח'}</h2>
            <p className="mt-1 text-base leading-6 text-muted-foreground">ייבוא שיחה, תקציר ומשימות. בחצי אוטומטי ובאוטומטי ריטה מכינה גם טיוטה, ושום הודעה לא נשלחת בלי אישורך.</p>
          </div>
        </div>

        <PersonalWaAccountSelector accounts={accounts} selectedIds={resolvedAccountId ? [resolvedAccountId] : []} activeId={resolvedAccountId} onActive={setAccountId} onChange={ids => { if (ids[0]) setAccountId(ids[0]); }} adding={false} />
        <section aria-labelledby="scan-range-title" className="space-y-3">
          <h3 id="scan-range-title" className="text-base font-semibold">טווח זמן לסריקה</h3>
          <div role="radiogroup" aria-label="טווח זמן לסריקת וואטסאפ" className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {WHATSAPP_SCAN_RANGES.map(item => (
              <button key={item.value} type="button" role="radio" aria-checked={range === item.value} onClick={() => setRange(item.value)} className={cn('min-h-10 rounded-lg border px-2 text-base font-medium transition-colors', range === item.value ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background hover:bg-muted')}>{item.label}</button>
            ))}
          </div>
          <Button type="button" variant="success" size="lg" className="w-full text-base" disabled={running || !phone} onClick={() => void run()}>
            {running ? <Loader2 className="h-5 w-5 animate-spin" /> : <Play className="h-5 w-5" />}
            {running ? 'מייבא, סורק ומנתח את השיחה' : 'הפעל ייבוא וסריקה'}
          </Button>
          {!phone && <p role="alert" className="text-base text-destructive">יש להוסיף מספר וואטסאפ ללקוח לפני הסריקה.</p>}
          {range === 'all' && <p className="text-base text-muted-foreground">ייסרק כל מה שהחיבור האישי מספק, עד 1,000 הודעות אחרונות.</p>}
        </section>

        <section aria-label="מצב ריטה ללקוח" className="rounded-xl border border-border bg-muted/20 p-3">
          <RitaModeSelector size="lg" showCurrent hints={SCAN_RITA_HINTS} className="w-full [&_[role=radiogroup]]:grid [&_[role=radiogroup]]:grid-cols-3" label="מצב ריטה ללקוח בסריקת וואטסאפ" identityScopes={[`lead:${leadId}`]} value={ritaMode} onChange={mode => void onRitaModeChange(mode)} />
        </section>

        {scansQuery.isLoading && <div className="flex items-center gap-2 text-base text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" />טוען סריקות שמורות</div>}
        {selected?.status === 'processing' && <div role="status" className="flex items-center gap-2 rounded-lg bg-muted p-3 text-base"><Loader2 className="h-5 w-5 animate-spin" />הסריקה בעיצומה. התוצאה תופיע כאן כשתהיה מוכנה.</div>}
        {selected?.status === 'failed' && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-base">הסריקה לא הושלמה: {scanFailureReason(selected.error)}. אפשר להפעיל אותה שוב.</div>}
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
                    <div key={task.id} className="rounded-xl border border-border bg-card p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-base font-semibold leading-6">{task.title}</p>
                          {task.due_at && <p className="mt-1 flex items-center gap-1.5 text-base text-muted-foreground"><CalendarClock className="h-4 w-4" />{new Intl.DateTimeFormat('he-IL', { dateStyle: 'full', timeStyle: 'short' }).format(new Date(task.due_at))}</p>}
                        </div>
                        {task.status === 'saved' && <span className="flex shrink-0 items-center gap-1 text-base font-medium text-success"><Check className="h-4 w-4" />נשמרה</span>}
                      </div>
                      {task.evidence && <blockquote className="mt-2 border-r-2 border-muted-foreground/30 pr-3 text-base leading-6 text-muted-foreground">מתוך השיחה: {task.evidence}</blockquote>}
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button type="button" variant={task.status === 'saved' ? 'outline' : 'success'} size="sm" disabled={task.status === 'saved' || savingTask === task.id} onClick={() => void saveTask(task)}>
                          {savingTask === task.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                          {task.status === 'saved' ? 'המשימה נשמרה' : 'אשר ושמור משימה'}
                        </Button>
                        {(task.status === 'saved' || task.action_type === 'signature' || task.action_type === 'meeting') && <Button type="button" variant="outline" size="sm" onClick={() => openRelevantAction(task)}>{task.action_type === 'signature' ? <FileSignature className="h-4 w-4" /> : <CalendarClock className="h-4 w-4" />}{task.action_type === 'signature' ? 'פתח חתימה דיגיטלית' : task.action_type === 'meeting' ? 'פתח סיורים' : 'פתח במשימות'}</Button>}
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
