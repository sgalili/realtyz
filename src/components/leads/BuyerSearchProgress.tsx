import { useEffect, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, Check, X, Search, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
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
  const [dismissed, setDismissed] = useState(new Set<string>());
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
      setDismissed(previous => new Set([...previous, cancelJob.id]));
      setCancelJobId(null);
      await queryClient.invalidateQueries({ queryKey: ['buyer-search'] });
      toast.success('חיפוש ההתאמות הופסק');
    } catch (error) {
      toast.error('עצירת החיפוש נכשלה', { description: error instanceof Error ? error.message : undefined });
    } finally {
      setCancelling(false);
    }
  };

  return (
    <>
      {job && (
        <div dir="rtl" role="status" aria-live="polite" className="fixed inset-x-3 bottom-12 z-40 w-auto max-w-[calc(100%-1.5rem)] overflow-hidden rounded-md border border-border bg-popover text-popover-foreground shadow-md sm:inset-x-auto sm:left-6 sm:w-96">
          <div className="flex items-center gap-3 px-3 py-2.5">
            {active ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary motion-reduce:animate-none" /> : job.status === 'failed' || job.status === 'partial' ? <AlertCircle className="h-4 w-4 shrink-0 text-muted-foreground" /> : <Check className="h-4 w-4 shrink-0 text-primary" />}
            <div className="min-w-0 flex-1 text-sm"><p className="truncate font-medium">{job.buyer_name}</p><p className="truncate text-xs text-muted-foreground">{job.step} · {job.matched_count.toLocaleString('en-US')} התאמות</p></div>
            <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label="נכסים מותאמים" title="נכסים מותאמים" onClick={() => navigate(`/lead-crm/${job.lead_id}`)}><Search className="h-4 w-4" /></Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0"
              aria-label={active ? 'ביטול חיפוש ההתאמות' : 'סגירת התקדמות החיפוש'}
              title={active ? 'ביטול החיפוש' : 'סגירת התקדמות החיפוש'}
              onClick={() => active ? setCancelJobId(job.id) : setDismissed(previous => new Set([...previous, job.id]))}
            ><X className="h-4 w-4" /></Button>
          </div>
          {active && <div className="h-0.5 animate-pulse bg-primary/30 motion-reduce:animate-none" />}
        </div>
      )}
      <AlertDialog open={!!cancelJob} onOpenChange={open => { if (!open && !cancelling) setCancelJobId(null); }}>
        <AlertDialogContent dir="rtl" className="max-w-md">
          <AlertDialogHeader className="text-right sm:text-right">
            <AlertDialogTitle>לעצור את התאמת הנכסים?</AlertDialogTitle>
            <AlertDialogDescription>
              {cancelJob ? `החיפוש עבור ${cancelJob.buyer_name} יופסק ולא ימשיך לשמור תוצאות חדשות.` : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancelling}>המשך חיפוש</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={cancelling}
              onClick={event => { event.preventDefault(); void confirmCancellation(); }}
            >
              {cancelling && <Loader2 className="h-4 w-4 animate-spin" />}
              עצירת החיפוש
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
