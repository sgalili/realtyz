import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, Copy, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { SelectBox } from '@/components/ui/multi-select-controls';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { DEPLOY_TRACKER_MIGRATION, FUNCTIONS, MIGRATIONS, lovablePrompt } from '@/lib/deployManifest';

type Status = { migrations: string[]; functions: Record<string, string> } | 'no-tracker';

/** Super Admin: what still has to run in Lovable, in order, with one prompt to copy. */
export function DeployChecklist() {
  const qc = useQueryClient();
  const status = useQuery({ queryKey: ['super-admin-deploy-status'], staleTime: 0, refetchOnWindowFocus: true, queryFn: async (): Promise<Status> => {
    const { data, error } = await (supabase.rpc as any)('super_admin_deploy_status');
    if (error) { if (error.code === 'PGRST202' || /does not exist|Could not find/i.test(error.message)) return 'no-tracker'; throw error; }
    return data as Exclude<Status, 'no-tracker'>;
  } });
  const [picked, setPicked] = useState<string[]>([]);
  const [confirm, setConfirm] = useState(false);
  const mark = useMutation({ mutationFn: async (names: string[]) => {
    const byRev = new Map<string, string[]>();
    for (const n of names) { const rev = FUNCTIONS.find(f => f.name === n)?.rev ?? ''; byRev.set(rev, [...(byRev.get(rev) ?? []), n]); }
    for (const [rev, list] of byRev) { const { error } = await (supabase.rpc as any)('super_admin_mark_functions_deployed', { _names: list, _rev: rev }); if (error) throw error; }
  }, onSuccess: () => { setPicked([]); setConfirm(false); void qc.invalidateQueries({ queryKey: ['super-admin-deploy-status'] }); toast.success('נשמר'); }, onError: () => toast.error('השמירה נכשלה. נסו שוב.') });

  // Pending functions are woken with a harmless OPTIONS request; a freshly deployed one reports its own rev on boot.
  const pinged = useRef('');
  const pendingNow = status.data && status.data !== 'no-tracker' ? FUNCTIONS.filter(f => (status.data as Exclude<Status, 'no-tracker'>).functions[f.name] !== f.rev).map(f => f.name) : [];
  const pingKey = pendingNow.join(',');
  useEffect(() => {
    if (!pingKey || pinged.current === pingKey) return;
    pinged.current = pingKey;
    const base = import.meta.env.VITE_SUPABASE_URL as string;
    void Promise.allSettled(pingKey.split(',').map(n => fetch(`${base}/functions/v1/${n}`, { method: 'OPTIONS' })))
      .then(() => new Promise(r => setTimeout(r, 2500))).then(() => qc.invalidateQueries({ queryKey: ['super-admin-deploy-status'] }));
  }, [pingKey, qc]);

  if (status.isLoading) return <p role="status">בודקת מה כבר רץ…</p>;
  if (status.isError) return <p role="alert" className="text-destructive">לא ניתן לבדוק את המצב כרגע</p>;
  const noTracker = status.data === 'no-tracker';
  const applied = noTracker ? [] : (status.data as Exclude<Status, 'no-tracker'>).migrations;
  const marks = noTracker ? {} : (status.data as Exclude<Status, 'no-tracker'>).functions;
  const pendingMigrations = noTracker ? [DEPLOY_TRACKER_MIGRATION] : MIGRATIONS.map(m => m.name).filter(n => !applied.includes(n));
  const pendingFunctions = noTracker ? [] : FUNCTIONS.filter(f => marks[f.name] !== f.rev).map(f => f.name);
  const prompt = lovablePrompt(pendingMigrations, pendingFunctions);
  const copy = async () => { try { await navigator.clipboard.writeText(prompt); toast.success('הפרומפט הועתק. הדביקו אותו בתוך Lovable.'); } catch { toast.error('ההעתקה נכשלה'); } };
  const allDone = !pendingMigrations.length && !pendingFunctions.length;
  const toggle = (n: string) => setPicked(c => c.includes(n) ? c.filter(x => x !== n) : [...c, n]);

  return <section dir="rtl" className="space-y-4">
    <div className={`rounded-2xl border p-4 ${allDone ? 'border-success/40 bg-success/10' : 'border-warning/40 bg-warning/10'}`}>
      <div className="flex items-center gap-2">
        {allDone ? <CheckCircle2 className="h-5 w-5 text-success" /> : <Clock className="h-5 w-5 text-warning" />}
        <h2 className="flex-1 text-base font-bold">{allDone ? 'הכל מעודכן בתוך Lovable' : noTracker ? 'צעד ראשון: הפעלת המעקב' : `ממתינים: ${pendingMigrations.length} מיגרציות, ${pendingFunctions.length} פונקציות`}</h2>
        <Button variant="ghost" size="icon" aria-label="בדיקה מחדש" title="בדיקה מחדש" onClick={() => void status.refetch()}><RefreshCw className={`h-4 w-4 ${status.isFetching ? 'animate-spin' : ''}`} /></Button>
      </div>
      {noTracker && <p className="mt-1 text-sm">מריצים פעם אחת את מיגרציית המעקב, חוזרים לכאן ולוחצים על בדיקה מחדש. מאותו רגע הדף יודע לבד מה כבר רץ.</p>}
      {!allDone && <>
        <pre dir="ltr" className="mt-3 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-background p-2 text-left text-xs">{prompt}</pre>
        <Button className="mt-2 w-full bg-success text-success-foreground hover:bg-success/90" onClick={() => void copy()}><Copy className="h-4 w-4" />העתקת פרומפט עבור Lovable</Button>
        <p className="mt-2 text-xs text-muted-foreground">אחרי ההרצה הכל מסומן לבד. חוזרים לדף הזה והוא בודק בעצמו.</p>
      </>}
    </div>

    <div className="space-y-1.5">
      <h3 className="text-sm font-bold">מיגרציות לפי הסדר</h3>
      <ol className="space-y-1">{MIGRATIONS.map((m, i) => {
        const done = !noTracker && applied.includes(m.name);
        return <li key={m.name} className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm">
          <span className="w-5 shrink-0 text-xs text-muted-foreground tabular-nums">{i + 1}</span>
          {done ? <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-label="רץ" /> : <Clock className="h-4 w-4 shrink-0 text-warning" aria-label="ממתין" />}
          <span className="min-w-0 flex-1"><span className="block">{m.what}</span><span dir="ltr" className="block truncate text-left text-[11px] text-muted-foreground">{m.name}</span></span>
        </li>;
      })}</ol>
    </div>

    {!noTracker && <div className="space-y-1.5">
      <div className="flex items-center gap-2"><h3 className="flex-1 text-sm font-bold">פונקציות שרת להפעלה מחדש</h3>
        {pendingFunctions.length > 0 && <Button variant="outline" size="sm" onClick={() => setPicked(picked.length === pendingFunctions.length ? [] : pendingFunctions)}>{picked.length === pendingFunctions.length ? 'ניקוי בחירה' : `בחירת כל הממתינות (${pendingFunctions.length})`}</Button>}
      </div>
      <ul className="grid gap-1 sm:grid-cols-2">{FUNCTIONS.map(f => {
        const done = marks[f.name] === f.rev;
        return <li key={f.name} className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm">
          {done ? <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-label="הופעלה" /> : <SelectBox label={`${f.name} הופעלה מחדש`} checked={picked.includes(f.name)} onChange={() => toggle(f.name)} />}
          <span dir="ltr" className={`min-w-0 flex-1 truncate text-left ${done ? 'text-muted-foreground' : ''}`}>{f.name}</span>
        </li>;
      })}</ul>
      {pendingFunctions.length > 0 && <p className="text-xs text-muted-foreground">פונקציות מסמנות את עצמן אחרי ההרצה. רק אם אחת נשארת ממתינה גם אחרי ההרצה, אפשר לסמן אותה ידנית.</p>}
      {picked.length > 0 && <Button className="w-full bg-success text-success-foreground hover:bg-success/90" onClick={() => setConfirm(true)}>סימון {picked.length} פונקציות כהופעלו</Button>}
    </div>}

    <AlertDialog open={confirm} onOpenChange={o => { if (!o && !mark.isPending) setConfirm(false); }}>
      <AlertDialogContent dir="rtl"><AlertDialogHeader className="text-right"><AlertDialogTitle>לסמן {picked.length} פונקציות כהופעלו מחדש?</AlertDialogTitle><AlertDialogDescription>הן ייעלמו מהפרומפט עד השינוי הבא בהן.</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel disabled={mark.isPending}>ביטול</AlertDialogCancel><Button className="bg-success text-success-foreground hover:bg-success/90" disabled={mark.isPending} onClick={() => mark.mutate([...picked])}>{mark.isPending ? 'שומרת…' : 'אישור'}</Button></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>;
}
