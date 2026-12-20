import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Venus, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { useSuperAdminGate } from '@/hooks/useSuperAdminGate';
import { usePendingInvitations } from './BrokerContactQueueCard';
type Classification = { processed: number; saved: number; skipped: number; remaining: number; total_pending: number };
export function BrokerGenderSort({ missing, onShowMissing, confirmSlot }: { missing?: number; onShowMissing?: () => void; /** Where the confirmation opens: a strip under the toolbar row. */ confirmSlot?: HTMLElement | null } = {}) {
  const gate = useSuperAdminGate();
  const qc = useQueryClient();
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const key = ['broker-gender-remaining', gate.uid];
  const read = async (process: boolean) => {
    const { data, error } = await supabase.rpc('admin_classify_verified_broker_genders', { _process: process }).abortSignal(AbortSignal.timeout(15000));
    if (error) throw error;
    return data as Classification;
  };
  const status = useQuery({ queryKey: key, enabled: gate.enabled, queryFn: () => read(false), staleTime: 30000, refetchInterval: 60000 });
  const pending = usePendingInvitations(gate.enabled, false);
  const unknown = (pending.data?.brokers ?? []).filter(b => !b.is_developer && b.gender !== 'male' && b.gender !== 'female' && (b.full_name ?? '').trim());
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const autoRan = useRef(false);
  /** The server's automatic sort for its own queue. */
  const drainQueue = async () => {
    const initial = await read(false);
    let done = 0;
    while (alive.current && done < initial.remaining) {
      const next = await read(true);
      done += next.processed;
      qc.setQueryData(key, next);
      if (!next.remaining || !next.processed) break;
    }
  };
  const refresh = () => Promise.all(['broker-gender-remaining','broker-contact-queue','admin-profiles'].map(k => qc.invalidateQueries({ queryKey: [k] })));
  const run = async (silent = false) => {
    if (busy || !gate.enabled) return;
    setBusy(true);
    try {
      await drainQueue();
      if (silent) return;
      // A second, AI based pass over every card still without a gender; only confident answers are saved and learned.
      await refresh();
      const fresh = await qc.fetchQuery({ queryKey: ['broker-contact-queue', gate.uid] }).catch(() => null) as { brokers?: typeof unknown } | null;
      const people = (fresh?.brokers ?? unknown).filter(b => !b.is_developer && b.gender !== 'male' && b.gender !== 'female' && (b.full_name ?? '').trim());
      let done = 0, saved = 0;
      setProgress({ done: 0, total: people.length });
      for (let i = 0; i < people.length && alive.current; i += 80) {
        const batch = people.slice(i, i + 80);
        const { data, error } = await supabase.functions.invoke('broker-gender-guess', { body: { people: batch.map(b => ({ id: b.user_id, name: b.full_name.trim().slice(0, 120) })) } });
        if (error) throw error;
        for (const r of ((data as { results?: { id: string; gender: 'male' | 'female' }[] })?.results ?? [])) {
          const { error: saveError } = await supabase.rpc('save_pending_broker_gender', { _broker: r.id, _gender: r.gender });
          if (!saveError) saved++;
        }
        done += batch.length;
        if (alive.current) setProgress({ done, total: people.length });
      }
      if (alive.current) toast.success(`זוהו ${saved} מתוך ${people.length}. השאר נשארו לבחירה ידנית`);
    } catch { if (alive.current && !silent) toast.error('הזיהוי נעצר. מה שנשמר נשאר; אפשר להריץ שוב.'); }
    finally {
      if (alive.current) { setBusy(false); setProgress(null); await refresh(); }
    }
  };
  // The server queue is sorted silently once on load; the AI pass runs only after a confirmation.
  useEffect(() => {
    if (autoRan.current || busy || !gate.enabled || !status.data?.remaining) return;
    autoRan.current = true;
    void run(true);
  }, [gate.enabled, status.data?.remaining, busy]);
  const total = missing ?? unknown.length;
  if (!gate.enabled) return null;
  // Nothing left without a gender: neither the icon nor the zero count.
  if (total === 0 && !busy && !confirming) return null;
  return <span className="inline-flex min-w-0 flex-wrap items-center gap-x-1">
    {<Button size="icon" variant="ghost" className="h-8 w-7" aria-label="זיהוי מגדר חוזר לכרטיסים ללא מגדר" title="זיהוי מגדר אוטומטי חוזר לכל מי שעדיין ללא מגדר" disabled={busy || pending.isLoading || !unknown.length} onClick={() => setConfirming(c => !c)}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Venus className="h-4 w-4" />}</Button>}
    {(missing !== undefined && onShowMissing ? <button type="button" className="text-xs tabular-nums text-muted-foreground hover:text-foreground" aria-label={`${missing} כרטיסים ללא מגדר, הצגה`} title="כרטיסים שעדיין לא הוגדר להם מגדר. לחיצה להצגתם" onClick={onShowMissing}><bdi>{missing}</bdi></button> : <span role="status" aria-live="polite" dir="rtl" className="text-xs tabular-nums text-muted-foreground" title="כרטיסים שעדיין לא הוגדר להם מגדר"><bdi>{pending.isLoading && missing === undefined ? '…' : total}</bdi></span>)}
{confirming && (() => { const box = <div role="group" aria-label="אישור זיהוי מגדר" dir="rtl" className="flex flex-wrap items-center gap-2 rounded-md border bg-background p-2 text-sm">
      <span className="min-w-0 flex-1">לסרוק שוב את {unknown.length} הכרטיסים ללא מגדר ולזהות אוטומטית? רק זיהוי בטוח נשמר, והשאר נשארים לבחירה ידנית.</span>
      <Button size="sm" variant="outline" onClick={() => setConfirming(false)}>ביטול</Button>
      <Button size="sm" className="bg-success text-success-foreground hover:bg-success/90" onClick={() => { setConfirming(false); void run(false); }}>סריקה ({unknown.length})</Button>
    </div>; return confirmSlot ? createPortal(box, confirmSlot) : box; })()}
    {busy && progress && <span role="status" dir="ltr" className="text-xs tabular-nums text-muted-foreground">{progress.done}/{progress.total}</span>}
  </span>;
}