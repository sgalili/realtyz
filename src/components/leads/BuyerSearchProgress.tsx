import { useEffect, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, Check, X, Search, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useBuyerSearch } from '@/hooks/useBuyerSearch';
import { startBuyerSearch } from '@/lib/buyerSearch.functions';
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
  const queryClient = useQueryClient();
  const started = useRef(new Set<string>());
  const [dismissed,setDismissed] = useState(new Set<string>());
  const navigate = useNavigate();
  useEffect(() => {
    // UI closes never cancel this request or change the persisted job.
    for (const job of query.data ?? []) {
      const reclaim = job.status === 'searching' && !!job.lease_until && Date.parse(job.lease_until) < Date.now();
      const attempt = `${job.id}:${job.lease_until ?? 'queued'}`;
      if ((job.status !== 'queued' && !reclaim) || started.current.has(attempt)) continue;
      started.current.add(attempt);
      void run({ data:{ jobId:job.id } }).catch(() => {}).finally(() => {
        void queryClient.invalidateQueries({ queryKey:['buyer-search'] });
      });
    }
  },[query.data,run,queryClient]);
  const job = query.data?.find(j => !dismissed.has(j.id) && (['queued','searching'].includes(j.status) || Date.now()-Date.parse(j.updated_at)<10*60000));
  if (!job) return null;
  const active = ['queued','searching'].includes(job.status);
  return <div dir="rtl" role="status" aria-live="polite" className="fixed z-40 bottom-12 inset-x-3 sm:inset-x-auto sm:left-6 w-auto sm:w-96 max-w-[calc(100%-1.5rem)] border border-border rounded-md bg-popover text-popover-foreground shadow-md overflow-hidden">
    <div className="flex items-center gap-3 px-3 py-2.5">
      {active ? <Loader2 className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none text-primary" /> : job.status === 'failed' || job.status === 'partial' ? <AlertCircle className="h-4 w-4 shrink-0 text-muted-foreground" /> : <Check className="h-4 w-4 shrink-0 text-primary" />}
      <div className="min-w-0 flex-1 text-sm"><p className="font-medium truncate">{job.buyer_name}</p><p className="text-xs text-muted-foreground truncate">{job.step} · {job.matched_count} התאמות</p></div>
      <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label="נכסים מותאמים" title="נכסים מותאמים" onClick={() => navigate(`/lead-crm/${job.lead_id}`)}><Search className="h-4 w-4" /></Button>
      <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label="סגירת התקדמות החיפוש" title="סגירת התקדמות החיפוש" onClick={() => setDismissed(previous => new Set([...previous,job.id]))}><X className="h-4 w-4" /></Button>
    </div>
    {active && <div className="h-0.5 bg-primary/30 animate-pulse motion-reduce:animate-none" />}
  </div>;
}