import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { useSuperAdminGate } from '@/hooks/useSuperAdminGate';

/** The name Yad2's WhatsApp gave in its reply, saved next to the broker's main name (never over it). */
export type WaReplyName = { broker_id: string; name: string; name_key: string; seen_at: string; review_state: 'pending' | 'kept' | 'renamed' | null; alias_ok: boolean };

const rpc = (name: string, args: Record<string, unknown>) => (supabase.rpc as never as (n: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: Error | null }>)(name, args);

// Many cards and list rows mount at once: their reads are collected for one tick and sent as one request.
let waiting = new Map<string, ((row: WaReplyName | null) => void)[]>();
let failing: ((e: unknown) => void)[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
function flush() {
  const batch = waiting; const fail = failing;
  waiting = new Map(); failing = []; timer = null;
  void rpc('get_broker_wa_reply_names', { _ids: [...batch.keys()] }).then(({ data, error }) => {
    if (error) throw error;
    const byId = new Map(((data ?? []) as WaReplyName[]).map(r => [r.broker_id, r]));
    for (const [id, done] of batch) done.forEach(resolve => resolve(byId.get(id) ?? null));
  }).catch(e => fail.forEach(reject => reject(e)));
}
function loadReplyName(brokerId: string) {
  return new Promise<WaReplyName | null>((resolve, reject) => {
    waiting.set(brokerId, [...(waiting.get(brokerId) ?? []), resolve]);
    failing.push(reject);
    if (!timer) timer = setTimeout(flush, 0);
  });
}

export function useBrokerWaReplyName(brokerId: string) {
  const gate = useSuperAdminGate();
  return useQuery({ queryKey: ['broker-wa-reply-name', brokerId], enabled: gate.enabled && !!brokerId, staleTime: 5 * 60_000, retry: false, queryFn: () => loadReplyName(brokerId) });
}

/**
 * "שם בוואטסאפ: X" where the broker's number is shown. When Yad2 named someone clearly different
 * (the number may be the office's), two small inline choices; the queue never waits for them.
 */
export function BrokerWaReplyName({ brokerId, className = '' }: { brokerId: string; className?: string }) {
  const qc = useQueryClient();
  const gate = useSuperAdminGate();
  const q = useBrokerWaReplyName(brokerId);
  const resolve = useMutation({
    mutationFn: async (action: 'rename' | 'keep') => {
      const { data, error } = await rpc('resolve_broker_wa_reply_name', { _broker: brokerId, _name_key: q.data!.name_key, _action: action });
      if (error) throw error;
      const r = data as { ok: boolean; error?: string };
      if (!r.ok) throw new Error(r.error === 'name_locked' ? 'השם נקבע לפי רשם המתווכים ולא ניתן לשנות אותו' : 'השם כבר לא שמור');
      return action;
    },
    onSuccess: action => {
      toast.success(action === 'rename' ? 'השם עודכן בכרטיס' : 'השם בכרטיס נשאר');
      void qc.invalidateQueries({ queryKey: ['broker-wa-reply-name', brokerId] });
      if (action === 'rename') { void qc.invalidateQueries({ queryKey: ['broker-contact-queue'] }); void qc.invalidateQueries({ queryKey: ['broker-wa-audit-sample'] }); }
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const row = q.data;
  if (!row) return null;
  const review = row.review_state === 'pending';
  return <span className={`inline-flex flex-wrap items-center gap-1.5 text-xs ${className}`}>
    <span className={review ? 'text-amber-700 dark:text-amber-400' : 'text-muted-foreground'} title={review ? 'יד2 העבירה את הפנייה לאדם אחר. ייתכן שהמספר שייך למשרד' : 'השם שיד2 נתנה בתשובה בוואטסאפ'}>שם בוואטסאפ: <b>{row.name}</b></span>
    {review && <>
      {gate.enabled && <Button size="sm" variant="outline" className="h-6 px-2 text-xs" disabled={resolve.isPending} onClick={() => resolve.mutate('rename')}>{resolve.isPending && resolve.variables === 'rename' ? <Loader2 className="h-3 w-3 animate-spin" /> : 'לעדכן שם'}</Button>}
      <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" disabled={resolve.isPending} onClick={() => resolve.mutate('keep')}>{resolve.isPending && resolve.variables === 'keep' ? <Loader2 className="h-3 w-3 animate-spin" /> : 'להשאיר'}</Button>
    </>}
  </span>;
}
