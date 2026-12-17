import { useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { DEPLOY_TRACKER_MIGRATION, FUNCTIONS, MIGRATIONS, lovablePrompt } from '@/lib/deployManifest';

type Status = { migrations: string[]; functions: Record<string, string> } | 'no-tracker';

/**
 * Super Admin: one thing only, kept live without refreshing: either "all up to date", or one button that copies
 * the text to paste in Lovable. Everything else (what runs, in which order, what marks itself) stays behind the scenes.
 */
export function DeployChecklist() {
  const qc = useQueryClient();
  const status = useQuery({ queryKey: ['super-admin-deploy-status'], staleTime: 0, refetchOnWindowFocus: true, refetchInterval: 8000, queryFn: async (): Promise<Status> => {
    const { data, error } = await (supabase.rpc as any)('super_admin_deploy_status');
    if (error) { if (error.code === 'PGRST202' || /does not exist|Could not find/i.test(error.message)) return 'no-tracker'; throw error; }
    return data as Exclude<Status, 'no-tracker'>;
  } });

  const noTracker = status.data === 'no-tracker';
  const live = status.data && !noTracker ? status.data as Exclude<Status, 'no-tracker'> : null;
  const pendingMigrations = noTracker ? [DEPLOY_TRACKER_MIGRATION] : live ? MIGRATIONS.map(m => m.name).filter(n => !live.migrations.includes(n)) : [];
  const pendingFunctions = live ? FUNCTIONS.filter(f => live.functions[f.name] !== f.rev).map(f => f.name) : [];

  // A freshly deployed function reports itself when it wakes; waking pending ones now and then marks them with no action needed.
  const lastPing = useRef(0);
  const pingKey = pendingFunctions.join(',');
  useEffect(() => {
    if (!pingKey || Date.now() - lastPing.current < 30_000) return;
    lastPing.current = Date.now();
    const base = import.meta.env.VITE_SUPABASE_URL as string;
    void Promise.allSettled(pingKey.split(',').map(n => fetch(`${base}/functions/v1/${n}`, { method: 'OPTIONS' })))
      .then(() => new Promise(r => setTimeout(r, 2500))).then(() => qc.invalidateQueries({ queryKey: ['super-admin-deploy-status'] }));
  }, [pingKey, status.dataUpdatedAt, qc]);

  if (status.isLoading) return <p role="status">בודקת…</p>;
  if (status.isError) return <p role="alert" className="text-destructive">לא ניתן לבדוק כרגע. הדף ינסה שוב לבד.</p>;
  const allDone = !pendingMigrations.length && !pendingFunctions.length;
  const prompt = lovablePrompt(pendingMigrations, pendingFunctions);
  const copy = async () => { try { await navigator.clipboard.writeText(prompt); toast.success('הועתק. מדביקים ב Lovable ושולחים.'); } catch { toast.error('ההעתקה נכשלה'); } };

  return <section dir="rtl" aria-live="polite">
    {allDone
      ? <div className="flex items-center gap-2 rounded-2xl border border-success/40 bg-success/10 p-4">
          <CheckCircle2 className="h-5 w-5 text-success" aria-hidden />
          <h2 className="text-base font-bold">הכל מעודכן. אין מה להריץ.</h2>
        </div>
      : <div className="space-y-2 rounded-2xl border border-success/40 bg-success/5 p-4">
          <h2 className="text-base font-bold">יש עדכון להריץ ב Lovable</h2>
          <Button className="h-12 w-full bg-success text-base text-success-foreground hover:bg-success/90" onClick={() => void copy()}><Copy className="h-5 w-5" />העתקה</Button>
          <p className="text-xs text-muted-foreground">מדביקים ב Lovable ושולחים. הדף מתעדכן לבד.</p>
        </div>}
  </section>;
}
