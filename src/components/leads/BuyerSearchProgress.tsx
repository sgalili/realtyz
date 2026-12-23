import { useEffect, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, Check, X, Search, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useBuyerSearch } from '@/hooks/useBuyerSearch';
import { cancelBuyerSearch, startBuyerSearch } from '@/lib/buyerSearch.functions';
import { useAuth } from '@/hooks/useAuth';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useNavigate } from '@/lib/router-compat';

export function BuyerSearchProgress() {
  const { user } = useAuth();
  const workspace = useActiveWorkspaceOwnerId();
  return <ScopedBuyerProgress key={`${user?.id}:${workspace}`} />;
}

function ScopedBuyerProgress() {
  const query = useBuyerSearch();
  const run = useServerFn(startBuyerSearch);
  const cancel = useServerFn(cancelBuyerSearch);
  const queryClient = useQueryClient();
  const started = useRef(new Set<string>());
  // Hiding the card never stops the search; hidden cards stay hidden for this browser session.
  const [dismissed, setDismissedState] = useState(() => { try { return new Set<string>(JSON.parse(sessionStorage.getItem('buyer-search-hidden') ?? '[]')); } catch { return new Set<string>(); } });
  const setDismissed = (next: (previous: Set<string>) => Set<string>) => setDismissedState(previous => { const value = next(previous); try { sessionStorage.setItem('buyer-search-hidden', JSON.stringify([...value].slice(-50))); } catch { /* private mode */ } return value; });
  const hide = (id: string) => { setDismissed(previous => new Set([...previous, id])); setCancelJobId(null); setDrag(0); };
  const [drag, setDrag] = useState(0);
  const dragStart = useRef<number | null>(null);
  const [cancelJobId, setCancelJobId] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    // Ordinary UI dismissal never cancels this request or changes the persisted job.
    for (const job of query.data ?? []) {
      const reclaim = job.status === 'searching' && !!job.lease_until && Date.parse(job.lease_until) < Date.now();
      const attempt = `${job.id}:${job.lease_until ?? 'queued'}`;
      if ((job.status !== 'queued' && !reclaim) || started.current.has(attempt)) continue;
      started.current.add(attempt);
      void run({ data: { jobId: job.id } }).catch(() => {}).finally(() => {
        void queryClient.invalidateQueries({ queryKey: ['buyer-search'] });
      });
    }
  }, [query.data, run, queryClient]);

  const job = query.data?.find(j => !dismissed.has(j.id) && (['queued', 'searching'].includes(j.status) || Date.now() - Date.parse(j.updated_at) < 10 * 60000));
  const cancelJob = query.data?.find(item => item.id === cancelJobId) ?? null;
  const active = !!job && ['queued', 'searching'].includes(job.status);

  const confirmCancellation = async () => {
    if (!cancelJob) return;
    setCancelling(true);
    try {
      await cancel({ data: { jobId: cancelJob.id } });
      hide(cancelJob.id);
      await queryClient.invalidateQueries({ queryKey: ['buyer-search'] });
      toast.success('חיפוש ההתאמות הופסק');
    } catch (error) {
      toast.error('עצירת החיפוש נכשלה', { description: error instanceof Error ? error.message : undefined });
    } finally {
      setCancelling(false);
    }
  };

  return job ? (
    <div dir="rtl" role="status" aria-live="polite"
      onPointerDown={event => { if ((event.target as HTMLElement).closest('button')) return; dragStart.current = event.clientY; (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId); }}
      onPointerMove={event => { if (dragStart.current !== null) setDrag(event.clientY - dragStart.current); }}
      onPointerUp={() => { if (dragStart.current === null) return; dragStart.current = null; if (Math.abs(drag) > 40) hide(job.id); else setDrag(0); }}
      onPointerCancel={() => { dragStart.current = null; setDrag(0); }}
      style={{ transform: drag ? `translateY(${drag}px)` : undefined, opacity: drag ? Math.max(0.2, 1 - Math.abs(drag) / 120) : undefined, touchAction: 'none' }}
      className="fixed inset-x-3 bottom-12 z-40 w-auto max-w-[calc(100%-1.5rem)] cursor-grab select-none overflow-hidden rounded-md border border-border bg-popover text-popover-foreground shadow-md transition-[opacity] sm:inset-x-auto sm:left-6 sm:w-96">
      <div className="mx-auto mt-1 h-1 w-8 rounded-full bg-muted-foreground/25" aria-hidden />
      <div className="flex items-center gap-3 px-3 pb-2.5 pt-1.5">
            {active ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary motion-reduce:animate-none" /> : job.status === 'failed' || job.status === 'partial' ? <AlertCircle className="h-4 w-4 shrink-0 text-muted-foreground" /> : <Check className="h-4 w-4 shrink-0 text-primary" />}
            <div className="min-w-0 flex-1 text-sm"><p className="truncate font-medium">{job.buyer_name}</p><p className="truncate text-xs text-muted-foreground">{job.step} · {job.matched_count.toLocaleString('en-US')} התאמות</p></div>
            <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label="נכסים מותאמים" title="נכסים מותאמים" onClick={() => navigate(`/lead-crm/${job.lead_id}`)}><Search className="h-4 w-4" /></Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0"
              aria-label={active ? 'הסתרה או עצירה של החיפוש' : 'סגירת התקדמות החיפוש'}
              title={active ? 'הסתרה או עצירה' : 'סגירה'}
              onClick={() => active ? setCancelJobId(cancelJobId === job.id ? null : job.id) : hide(job.id)}
            ><X className="h-4 w-4" /></Button>
      </div>
      {cancelJob && cancelJob.id === job.id && <div className="flex gap-2 border-t border-border px-3 py-2">
        <Button type="button" size="sm" className="h-9 flex-1 bg-[#16a34a] text-white hover:bg-[#15803d]" onClick={() => hide(job.id)}>המשך ברקע</Button>
        <Button type="button" size="sm" variant="outline" className="h-9 flex-1 border-destructive/40 text-destructive hover:bg-destructive/10" disabled={cancelling} onClick={() => void confirmCancellation()}>
          {cancelling && <Loader2 className="h-4 w-4 animate-spin" />}עצירת החיפוש
        </Button>
      </div>}
      {active && <div className="h-0.5 animate-pulse bg-primary/30 motion-reduce:animate-none" />}
    </div>
  ) : null;
}
