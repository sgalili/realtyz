import { brokerStatusErrorDelay } from '@/lib/brokerStatusPolling';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, Loader2, Plus, Search, Unplug } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { brokerWhatsAppRequest } from '@/lib/brokerWhatsAppRequest';
import { useAuth } from '@/hooks/useAuth';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { SelectAllRow, SelectBox } from '@/components/ui/multi-select-controls';
import { useSuperAdminGate } from '@/hooks/useSuperAdminGate';
import { newestImportsFirst } from '@/lib/adminImportPresentation';
import { mergeDiscoverySelection, type DiscoverySelection } from '@/lib/brokerDiscoverySelection';

type Batch = { id: string; status: 'running' | 'stopped' | 'completed' };
async function call(body: Record<string, unknown>) {
  return brokerWhatsAppRequest<{ batch?: Batch | null }>('broker-whatsapp-worker', body);
}

export function BulkBrokerWhatsAppScan({ openSignal = 0, scanActive = false, disconnected = false, connectionPending = false, onReconnect, asRow = false }: {
  openSignal?: number;
  /** A full-width line inside the scanner menu instead of the bar's icon. */
  asRow?: boolean;
  scanActive?: boolean;
  disconnected?: boolean;
  connectionPending?: boolean;
  onReconnect?: () => void;
} = {}) {
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const { user } = useAuth();
  const gate = useSuperAdminGate();
  const [open, setOpen] = useState(false);
  useEffect(() => { if (openSignal) setOpen(true); }, [openSignal]);
  const selectionKey = ['broker-whatsapp-selection', gate.uid];
  const [selected, setSelected] = useState<Set<string>>(() => new Set(qc.getQueryData<DiscoverySelection>(selectionKey)?.selected ?? []));
  const updateSelected = (next: Set<string>) => {
    setSelected(next);
    const previous = qc.getQueryData<DiscoverySelection>(selectionKey);
    qc.setQueryData(selectionKey, { selected: [...next], seen: previous?.seen ?? [] });
  };
  const targets = useQuery({ queryKey: ['broker-whatsapp-bulk-targets', gate.uid], enabled: open && gate.enabled, retry: false, staleTime: 0, gcTime: 1800000, queryFn: async () => {
    const data = await brokerWhatsAppRequest<{ brokers?: { user_id: string; full_name: string; created_at: string }[] }>('broker-whatsapp-worker', { action: 'bulk_targets' });
    return newestImportsFirst((data?.brokers ?? []) as { user_id: string; full_name: string; created_at: string }[]);
  } });
  useEffect(() => {
    if (!targets.data || !gate.enabled) return;
    const next = mergeDiscoverySelection(qc.getQueryData<DiscoverySelection>(selectionKey), targets.data.map(row => row.user_id));
    qc.setQueryData(selectionKey, next);
    setSelected(new Set(next.selected));
  }, [targets.data, gate.uid, gate.enabled, qc]);
  const key = ['broker-whatsapp-batch', user?.id];
  const working = useRef(false);
  const status = useQuery({ queryKey: key, enabled: gate.enabled, retry: false, staleTime: 30000, gcTime: 1800000, queryFn: () => call({ action: 'batch_status' }), refetchInterval: query => query.state.error ? brokerStatusErrorDelay(query.state.fetchFailureCount) : query.state.data?.batch?.status === 'running' ? 4000 : 15000 });
  const running = busy || scanActive || status.data?.batch?.status === 'running';
  const scan = async () => {
    if (working.current || selected.size === 0) return;
    const brokerIds = [...selected];
    const adding = scanActive || status.data?.batch?.status === 'running';
    setOpen(false);
    working.current = true;
    setBusy(true);
    try {
      const started = await call({ action: 'start_selected_batch', broker_ids: brokerIds, confirmed: true });
      if (!started.batch) throw new Error('לא נוצרה פעולת איתור');
      qc.setQueryData(key, { batch: started.batch });
      toast.success(adding ? 'הכרטיסים החדשים נוספו לגילוי הפעיל' : 'המשימות נשמרו וימשיכו ברקע');
    } catch {
      toast.error('לא ניתן לאשר אם הרשימה התווספה. בדקו את מצב הגילוי לפני ניסיון נוסף.');
    } finally {
      working.current = false;
      setBusy(false);
      void qc.invalidateQueries({ queryKey: key });
      void qc.invalidateQueries({ queryKey: ['broker-whatsapp-job'] });
      void qc.invalidateQueries({ queryKey: ['broker-whatsapp-invitation-eligibility'] });
    }
  };
  const label = disconnected ? 'הקו מנותק. לחיצה מחברת מחדש וממשיכה מאותה נקודה' : running ? 'הוספת כרטיסים חדשים לגילוי הפעיל' : 'איתור וייבוא WhatsApp לכל המתווכים החסרים';
  return <>
    {asRow ? <button type="button" className="flex w-full items-center gap-1.5 rounded-md py-1 text-start text-sm font-semibold disabled:opacity-50" disabled={busy || (!scanActive && status.isLoading)} aria-busy={busy} onClick={() => setOpen(true)}>
      {busy ? <Loader2 className="h-4 w-4 animate-spin text-lead-whatsapp" /> : <Plus className="h-4 w-4 text-lead-whatsapp" />}{running ? 'הוספת מתווכים שעוד לא נסרקו לסריקה הפעילה' : 'סריקת וואטסאפ למתווכים שעוד לא נסרקו'}<ChevronLeft className="ms-auto h-4 w-4 text-muted-foreground" />
    </button> : <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0 bg-transparent text-lead-whatsapp shadow-none hover:bg-transparent hover:text-lead-whatsapp active:bg-transparent focus-visible:bg-transparent" aria-label={label} title={label} disabled={connectionPending || (!disconnected && !scanActive && status.isLoading)} aria-busy={busy || connectionPending} onClick={() => { if (disconnected) onReconnect?.(); else setOpen(true); }}>
      {busy || connectionPending ? <Loader2 className="h-4 w-4 animate-spin" /> : disconnected ? <Unplug className="h-4 w-4 text-destructive" /> : running ? <Plus className="h-5 w-5" /> : <Search className="h-4 w-4" />}
    </Button>}
    <Dialog open={open} onOpenChange={setOpen}><DialogContent dir="rtl" className="max-h-[85dvh] max-w-lg overflow-y-auto text-right"><DialogHeader><DialogTitle>{running ? 'הוספת כרטיסים לגילוי הפעיל' : 'גילוי מספרי וואטסאפ'}</DialogTitle><DialogDescription>{running ? 'בחרו מתווכים חדשים להוספה לתור בלי לעצור את הגילוי הפעיל.' : 'להתחיל גילוי עבור המתווכים שנבחרו?'}</DialogDescription></DialogHeader>
      <p className="text-sm text-muted-foreground">המשימות ימשיכו ברקע גם לאחר יציאה מהאתר, בהתאם למכסה ולהשהיה של הקו.</p>
      {targets.isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : targets.isError ? <p role="alert" className="text-destructive">{targets.error.message}</p> : <>
        <SelectAllRow total={targets.data?.length ?? 0} selected={selected.size} onToggle={() => updateSelected(selected.size === targets.data?.length ? new Set() : new Set(targets.data?.map(b => b.user_id)))} />
        <ul className="max-h-[45dvh] overflow-y-auto divide-y divide-border">{targets.data?.map(b => <li key={b.user_id} className="flex items-center gap-3 py-3"><SelectBox checked={selected.has(b.user_id)} label={`בחירת ${b.full_name}`} onChange={() => { const next = new Set(selected); if (next.has(b.user_id)) next.delete(b.user_id); else next.add(b.user_id); updateSelected(next); }} /><span className="min-w-0 break-words">{b.full_name}</span></li>)}</ul>
        {!targets.data?.length && <p className="text-muted-foreground">אין מתווכים זמינים לגילוי כרגע.</p>}
      </>}
      <div className="flex items-center justify-between gap-3"><Button variant="outline" onClick={() => setOpen(false)}>ביטול</Button><Button disabled={targets.isFetching || targets.isError || !selected.size} onClick={() => void scan()}>{running ? <Plus className="h-4 w-4" /> : <Search className="h-4 w-4" />}{running ? `הוספה לגילוי (${selected.size})` : `התחלת גילוי (${selected.size})`}</Button></div>
    </DialogContent></Dialog>
  </>;
}
