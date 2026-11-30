import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Search, Square, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { brokerWhatsAppRequest } from '@/lib/brokerWhatsAppRequest';
import { useAuth } from '@/hooks/useAuth';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { SelectAllRow, SelectBox } from '@/components/ui/multi-select-controls';
import { useSuperAdminGate } from '@/hooks/useSuperAdminGate';
import { ScannerActionConfirm } from './ScannerActionConfirm';
import { newestImportsFirst } from '@/lib/adminImportPresentation';
import { mergeDiscoverySelection, type DiscoverySelection } from '@/lib/brokerDiscoverySelection';

type Batch = { id: string; status: 'running' | 'stopped' | 'completed' };
async function call(body: Record<string, unknown>) {
  return brokerWhatsAppRequest<{batch?:Batch|null;results?:{status:string}[];next?:string|null;stopped?:boolean}>('broker-whatsapp-worker', body);
}

export function BulkBrokerWhatsAppScan() {
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const {user}=useAuth();
  const gate = useSuperAdminGate();
  const [open, setOpen] = useState(false);
  const [stopOpen, setStopOpen] = useState(false);
  const selectionKey = ['broker-whatsapp-selection', gate.uid];
  const [selected, setSelected] = useState<Set<string>>(() => new Set(qc.getQueryData<DiscoverySelection>(selectionKey)?.selected ?? []));
  const updateSelected = (next: Set<string>) => {
    setSelected(next);
    const previous = qc.getQueryData<DiscoverySelection>(selectionKey);
    qc.setQueryData(selectionKey, { selected: [...next], seen: previous?.seen ?? [] });
  };
  const targets = useQuery({ queryKey: ['broker-whatsapp-bulk-targets', gate.uid], enabled: open && gate.enabled, retry: false, staleTime: 30000, gcTime: 1800000, queryFn: async () => {
    const data = await brokerWhatsAppRequest<{brokers?: { user_id: string; full_name: string; created_at: string }[]}>('broker-whatsapp-worker', { action: 'bulk_targets' });
    const rows = newestImportsFirst((data?.brokers ?? []) as { user_id: string; full_name: string; created_at: string }[]);
    return rows;
  } });
  useEffect(() => {
    if (!targets.data || !gate.enabled) return;
    const next = mergeDiscoverySelection(qc.getQueryData<DiscoverySelection>(selectionKey), targets.data.map(row => row.user_id));
    qc.setQueryData(selectionKey, next);
    setSelected(new Set(next.selected));
  }, [targets.data, gate.uid, gate.enabled, qc]);
  const includeNew = async () => {
    const previous = new Set(qc.getQueryData<DiscoverySelection>(selectionKey)?.seen ?? []);
    const result = await targets.refetch();
    if (result.error) { toast.error('לא ניתן לרענן את הרשימה כרגע. הבחירה הקודמת נשמרה.'); return; }
    const added = (result.data ?? []).filter(row => !previous.has(row.user_id)).length;
    toast.success(added ? `נוספו ${added} כרטיסים חדשים לבחירה` : 'הרשימה מעודכנת; אין כרטיסים חדשים זמינים לגילוי');
  };
  const key=['broker-whatsapp-batch',user?.id];
  const stopping=useRef(false);
  const working=useRef(false);
  const currentBatch=useRef<string|null>(null);
  const status=useQuery({queryKey:key,enabled:gate.enabled,retry:false,staleTime:30000,gcTime:1800000,queryFn:()=>call({action:'batch_status'}),refetchInterval:query=>query.state.error || query.state.data?.batch?.status==='running'?4000:15000});
  const cancel=useMutation({mutationFn:(id:string)=>call({action:'cancel_batch',batch_id:id}),onSuccess:()=>{
    setStopOpen(false);qc.setQueryData(key,{batch:null});void qc.invalidateQueries({queryKey:['broker-wa-scanner']});void qc.invalidateQueries({queryKey:['broker-wa-scanner-job']});void qc.invalidateQueries({queryKey:['broker-whatsapp-job']});toast.success('איתור WhatsApp נעצר. המספרים שנמצאו נשמרו.');
  },onError:()=>{stopping.current=false;toast.error('העצירה לא אושרה. אפשר לנסות שוב.');}});
  const running=busy || status.data?.batch?.status==='running';
  const stop=()=>{stopping.current=true;const id=currentBatch.current??status.data?.batch?.id;if(id)cancel.mutate(id);};
  const scan = async () => {
    if (working.current || selected.size === 0) return;
    const brokerIds = [...selected];
    setOpen(false);
    working.current=true;stopping.current=false;currentBatch.current=null;
    setBusy(true);
    try {
      const started=await call({action:'start_selected_batch',broker_ids:brokerIds,confirmed:true});
      if(!started.batch)throw new Error('לא נוצרה פעולת איתור');
      const batch=started.batch;
      currentBatch.current=batch.id;qc.setQueryData(key,{batch});
      if(stopping.current){await cancel.mutateAsync(batch.id);return;}
      toast.success('המשימות נשמרו וימשיכו ברקע');
    } catch { if(!stopping.current)toast.error('לא ניתן לאשר אם הריצה התחילה. בדקו את מצב הגילוי לפני ניסיון נוסף.'); }
    finally { working.current=false;setBusy(false);void qc.invalidateQueries({queryKey:key});void qc.invalidateQueries({ queryKey: ['broker-whatsapp-job'] });void qc.invalidateQueries({queryKey:['broker-whatsapp-invitation-eligibility']}); }
  };
  const label=running?'עצירת איתור WhatsApp':'איתור וייבוא WhatsApp לכל המתווכים החסרים';
  // Icon-only: lives inside the scanner card header next to the connection control.
  return <><Button size="icon" variant="ghost" className="text-lead-whatsapp" aria-label={label} title={label} disabled={cancel.isPending || status.isLoading} aria-busy={busy || cancel.isPending} onClick={()=>{ if(running)setStopOpen(true);else setOpen(true); }}>{cancel.isPending?<Loader2 className="h-4 w-4 animate-spin"/>:running?<Square className="h-4 w-4"/>:<Search className="h-4 w-4"/>}</Button>
    {running && <Button size="icon" variant="ghost" className="h-8 w-7 text-lead-whatsapp" aria-label="גילוי מספרי וואטסאפ לכרטיסים חדשים" title="כלילת כרטיסים חדשים בגילוי" onClick={() => setOpen(true)}><RefreshCw className="h-4 w-4" /></Button>}
    <ScannerActionConfirm open={stopOpen} onOpenChange={setStopOpen} title="עצירת גילוי וואטסאפ" description="לבטל את יתרת הגילוי ואת הפניות הממתינות שלו? המספרים שכבר נשמרו לא יימחקו. פנייה שנשלחה אינה ניתנת לביטול." confirmLabel="עצירת הגילוי" pending={cancel.isPending} onConfirm={stop} />
    <Dialog open={open} onOpenChange={setOpen}><DialogContent dir="rtl" className="max-h-[85dvh] max-w-lg overflow-y-auto text-right"><DialogHeader><DialogTitle>גילוי מספרי וואטסאפ</DialogTitle><DialogDescription>להתחיל גילוי עבור המתווכים שנבחרו?</DialogDescription></DialogHeader>
      <p className="text-sm text-muted-foreground">המשימות ימשיכו ברקע גם לאחר יציאה מהאתר, בהתאם למכסה ולהשהיה של הקו.</p>
      <Button variant="outline" className="h-auto min-h-10 w-full gap-2 whitespace-normal text-lead-whatsapp" disabled={targets.isFetching} onClick={() => void includeNew()}><RefreshCw className={`h-4 w-4 shrink-0 ${targets.isFetching ? 'animate-spin' : ''}`} />כלילת כרטיסים חדשים מאז הסריקה האחרונה</Button>
      {targets.isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : targets.isError ? <p role="alert" className="text-destructive">{targets.error.message}</p> : <>
        <SelectAllRow total={targets.data?.length ?? 0} selected={selected.size} onToggle={() => updateSelected(selected.size === targets.data?.length ? new Set() : new Set(targets.data?.map(b => b.user_id)))} />
        <ul className="max-h-[45dvh] overflow-y-auto divide-y divide-border">{targets.data?.map(b => <li key={b.user_id} className="flex items-center gap-3 py-3"><SelectBox checked={selected.has(b.user_id)} label={`בחירת ${b.full_name}`} onChange={() => { const next = new Set(selected); if(next.has(b.user_id))next.delete(b.user_id);else next.add(b.user_id);updateSelected(next); }} /><span className="min-w-0 break-words">{b.full_name}</span></li>)}</ul>
        {!targets.data?.length && <p className="text-muted-foreground">אין מתווכים זמינים לגילוי כרגע.</p>}
      </>}
      <div className="flex items-center justify-between gap-3"><Button variant="outline" onClick={() => setOpen(false)}>ביטול</Button><Button disabled={targets.isFetching || targets.isError || !selected.size} onClick={() => void scan()}><Search className="h-4 w-4" />התחלת גילוי ({selected.size})</Button></div>
    </DialogContent></Dialog>
  </>;
}
