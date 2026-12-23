import { useEffect, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQuery } from '@tanstack/react-query';
import { Check, ExternalLink, Lightbulb, ListChecks, Loader2, ScanSearch } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { useNavigate, useSearchParams } from '@/lib/router-compat';
import { WHATSAPP_SCAN_RANGES, type WhatsAppScanRange, type WhatsAppScanTask } from '@/lib/clientWhatsAppScan';
import { approveClientWhatsAppScanTask, startClientWhatsAppScan } from '@/lib/clientWhatsAppScan.functions';
import { parseScan, type ClientWhatsAppScan } from './ClientWhatsAppScanPanel';

type Row = { id: string; name: string; state: 'waiting' | 'running' | 'done' | 'failed'; scan?: ClientWhatsAppScan; error?: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The client card's WhatsApp scan, run for many leads at once (opened by Rita):
 * each chat is imported, summarized and gets suggested tasks to approve. Nothing is sent.
 */
export function BulkLeadWhatsAppScan() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const ids = (params.get('ids') ?? '').split(',').filter(id => UUID.test(id)).slice(0, 25);
  const rangeParam = params.get('range') ?? '2';
  const range = (WHATSAPP_SCAN_RANGES.some(item => item.value === rangeParam) ? rangeParam : '2') as WhatsAppScanRange;
  const rangeLabel = WHATSAPP_SCAN_RANGES.find(item => item.value === range)?.label ?? '';
  const start = useServerFn(startClientWhatsAppScan);
  const approve = useServerFn(approveClientWhatsAppScanTask);
  const leads = useQuery({
    queryKey: ['bulk-wa-scan-leads', ids.join(',')],
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from('leads').select('id,full_name').in('id', ids);
      if (error) throw error;
      return ids.flatMap(id => { const lead = (data ?? []).find(row => row.id === id); return lead ? [{ id, name: lead.full_name || 'ללא שם' }] : []; });
    },
  });
  const [rows, setRows] = useState<Row[]>([]);
  const [saving, setSaving] = useState<string | null>(null);
  const started = useRef(false);
  const update = (id: string, patch: Partial<Row>) => setRows(current => current.map(row => row.id === id ? { ...row, ...patch } : row));

  useEffect(() => {
    if (started.current || !user?.id || !leads.data?.length) return;
    started.current = true;
    const queue = leads.data.map(lead => ({ ...lead, state: 'waiting' as const }));
    setRows(queue);
    const pending = [...queue];
    // Two chats at a time keeps the personal line and the analysis responsive.
    const worker = async () => {
      for (let next = pending.shift(); next; next = pending.shift()) {
        update(next.id, { state: 'running' });
        try {
          const result = await start({ data: { leadId: next.id, workspaceId: user.id, range, requestId: crypto.randomUUID() } });
          update(next.id, { state: 'done', scan: parseScan(result as unknown as Record<string, unknown>) });
        } catch (error) {
          update(next.id, { state: 'failed', error: error instanceof Error ? error.message : 'הסריקה לא הושלמה' });
        }
      }
    };
    void Promise.all([worker(), worker()]);
  }, [leads.data, user?.id, range, start]);

  const saveTask = async (row: Row, task: WhatsAppScanTask) => {
    if (!row.scan) return;
    setSaving(task.id);
    try {
      await approve({ data: { scanId: row.scan.id, taskId: task.id } });
      update(row.id, { scan: { ...row.scan, tasks: row.scan.tasks.map(item => item.id === task.id ? { ...item, status: 'saved' } : item) } });
      toast.success('המשימה נשמרה בכרטיס הלקוח');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'שמירת המשימה נכשלה'); }
    finally { setSaving(null); }
  };

  const done = rows.filter(row => row.state === 'done' || row.state === 'failed').length;
  if (!ids.length) return <p dir="rtl" className="p-6 text-center text-base text-muted-foreground">לא נבחרו לקוחות לסריקה. אפשר לבקש בשיחה עם ריטה לסרוק את שיחות הוואטסאפ של הלקוחות האחרונים.</p>;
  return (
    <div dir="rtl" className="mx-auto max-w-3xl space-y-4 p-4">
      <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-4">
        <ScanSearch className="h-6 w-6 shrink-0 text-primary" />
        <div className="min-w-0">
          <p className="text-base font-semibold">סריקה של {ids.length} לקוחות · {rangeLabel}</p>
          <p className="text-sm text-muted-foreground">{done < rows.length || !rows.length ? `נסרקו ${done} מתוך ${rows.length || ids.length}. אפשר להישאר בעמוד עד הסיום` : 'הסריקה הושלמה. ללא שליחת הודעות'}</p>
        </div>
      </div>
      {leads.isError && <p role="alert" className="text-base text-destructive">טעינת הלקוחות נכשלה. רעננו את העמוד.</p>}
      {rows.map(row => (
        <section key={row.id} aria-label={row.name} className="space-y-3 rounded-xl border border-border bg-card p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold">{row.name}</h2>
            <Button type="button" variant="ghost" size="sm" className="gap-1" onClick={() => navigate(`/lead-crm/${row.id}`)}><ExternalLink className="h-4 w-4" />כרטיס</Button>
          </div>
          {row.state === 'waiting' && <p className="text-sm text-muted-foreground">ממתין לסריקה</p>}
          {row.state === 'running' && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />מייבא ומנתח את השיחה</p>}
          {row.state === 'failed' && <p role="alert" className="text-sm text-destructive">{row.error}</p>}
          {row.state === 'done' && row.scan && <>
            <p className="whitespace-pre-wrap text-base leading-7">{row.scan.summary}</p>
            {row.scan.tasks.length > 0 && <div className="space-y-2">
              <p className="flex items-center gap-2 text-sm font-semibold"><ListChecks className="h-4 w-4 text-lead-task" />הצעות לפעולה</p>
              {row.scan.tasks.map(task => (
                <div key={task.id} className="flex items-center justify-between gap-2 rounded-lg border border-border p-2">
                  <span className="min-w-0 text-sm">{task.title}{task.due_at ? ` · ${new Intl.DateTimeFormat('he-IL', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(task.due_at))}` : ''}</span>
                  <Button type="button" size="sm" variant={task.status === 'saved' ? 'outline' : 'success'} disabled={task.status === 'saved' || saving === task.id} onClick={() => void saveTask(row, task)}>
                    {saving === task.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}{task.status === 'saved' ? 'נשמרה' : 'אישור'}
                  </Button>
                </div>
              ))}
            </div>}
            {row.scan.tip && <p className="flex items-start gap-2 rounded-lg bg-primary/5 p-3 text-sm"><Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-primary" />{row.scan.tip}</p>}
          </>}
        </section>
      ))}
    </div>
  );
}
