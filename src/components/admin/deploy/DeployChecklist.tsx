import { useEffect, useRef, useState } from 'react';
import { copyText } from '@/lib/copyText';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Copy, Loader2, Rocket } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { DEPLOY_TRACKER_MIGRATION, FUNCTIONS, MIGRATIONS, lovablePrompt } from '@/lib/deployManifest';
import { DEPLOY_STEP_EVENT, DEPLOY_STEP_KEY, usePublishPending } from '@/hooks/useDeployPending';

type Status = { migrations: string[]; functions: Record<string, string> } | 'no-tracker';

/**
 * Super Admin: one thing only, kept live without refreshing: either "all up to date", or one button that copies
 * the text to paste in Lovable. Everything else (what runs, in which order, what marks itself) stays behind the scenes.
 */
const STEP_KEY = DEPLOY_STEP_KEY;
type Step = { prompt: string; step: 'copied' | 'running'; at: number };
const readStep = (): Step | null => { try { return JSON.parse(localStorage.getItem(STEP_KEY) ?? 'null'); } catch { return null; } };

// Inline colors: a class can lose to the button's own variant or a stale stylesheet; red here is always red.
const RED_BUTTON = { backgroundColor: '#d22b2b', color: '#ffffff', opacity: 1 } as const;
const ORANGE_BUTTON = { backgroundColor: '#f97316', color: '#ffffff', opacity: 1 } as const;
export function DeployChecklist() {
  const qc = useQueryClient();
  const publishPending = usePublishPending(true);
  // Copy, then "I ran it in Lovable", then the page waits by itself until the run shows up as done.
  const [saved, setSaved] = useState<Step | null>(() => (typeof window === 'undefined' ? null : readStep()));
  const keep = (next: Step | null) => { setSaved(next); try { if (next) localStorage.setItem(STEP_KEY, JSON.stringify(next)); else localStorage.removeItem(STEP_KEY); } catch { /* private mode */ } window.dispatchEvent(new Event(DEPLOY_STEP_EVENT)); };
  const running = saved?.step === 'running';
  const status = useQuery({ queryKey: ['super-admin-deploy-status'], staleTime: 0, refetchOnWindowFocus: true, refetchInterval: running ? 4000 : 8000, queryFn: async (): Promise<Status> => {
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
    if (!pingKey || Date.now() - lastPing.current < (running ? 12_000 : 30_000)) return;
    lastPing.current = Date.now();
    const base = import.meta.env.VITE_SUPABASE_URL as string;
    void Promise.allSettled(pingKey.split(',').map(n => fetch(`${base}/functions/v1/${n}`, { method: 'OPTIONS' })))
      .then(() => new Promise(r => setTimeout(r, 2500))).then(() => qc.invalidateQueries({ queryKey: ['super-admin-deploy-status'] }));
  }, [pingKey, status.dataUpdatedAt, qc, running]);

  const allDone = !!status.data && !pendingMigrations.length && !pendingFunctions.length;
  // Left over from an earlier run: a migration older than the newest one already applied, or a function that already
  // reports a version, just an older one (it ran before the site was published, so the new code never took effect).
  const newestApplied = live ? [...live.migrations].sort().pop() ?? '' : '';
  const leftoverMigrations = pendingMigrations.filter(n => newestApplied && n < newestApplied);
  const staleFunctions = live ? pendingFunctions.filter(n => !!live.functions[n]) : [];
  const whatOf = (n: string) => MIGRATIONS.find(m => m.name === n)?.what;
  const prompt = lovablePrompt(pendingMigrations, pendingFunctions);
  const [manual, setManual] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (saved?.step !== 'running') return; const t = window.setInterval(() => setNow(Date.now()), 10_000); return () => window.clearInterval(t); }, [saved?.step]);
  // Done: forget the step. A different prompt (part ran, or something new arrived) starts again from copy.
  useEffect(() => {
    if (!saved) return;
    if (allDone) { keep(null); toast.success('ההרצה ב Lovable הסתיימה. הכל מעודכן.'); }
    else if (status.data && saved.prompt !== prompt && saved.step === 'copied') keep(null);
  }, [allDone, prompt, status.data]); // eslint-disable-line react-hooks/exhaustive-deps

  if (status.isLoading) return <p role="status">בודקת…</p>;
  if (status.isError) return <p role="alert" className="text-destructive">לא ניתן לבדוק כרגע. הדף ינסה שוב לבד.</p>;
  const copy = async () => { if (await copyText(prompt)) { setManual(false); keep({ prompt, step: 'copied', at: Date.now() }); toast.success('הועתק. מדביקים ב Lovable ושולחים.'); } else { setManual(true); toast.error('ההעתקה האוטומטית נחסמה. מסמנים את הטקסט שנפתח ומעתיקים ידנית.'); } };
  const ran = () => { keep({ prompt, step: 'running', at: Date.now() }); void qc.invalidateQueries({ queryKey: ['super-admin-deploy-status'] }); };
  const step = saved?.step;
  // After 3 minutes of waiting, the waiting line turns into a button to copy and run again.
  const overdue = step === 'running' && !!saved && now - saved.at > 3 * 60_000;

  return <section dir="rtl" aria-live="polite">
    {allDone
      ? <div className="space-y-1 rounded-2xl border border-success/40 bg-success/10 p-4">
          <div className="flex items-center gap-2"><CheckCircle2 className="h-5 w-5 text-success" aria-hidden /><h2 className="text-base font-bold">הכל מעודכן. אין מה להריץ.</h2></div>
          {/* Standing health check, refreshed by itself: every migration in the code is marked as run, every function reports its current version. */}
          {live && <p className="text-xs text-muted-foreground">בדיקה קבועה: כל {MIGRATIONS.length} המיגרציות רצו, כל {FUNCTIONS.length} הפונקציות בגרסה הנכונה{publishPending ? ', ויש שינויים באתר שעוד לא פורסמו' : ''}. נבדק ב {new Date(status.dataUpdatedAt).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</p>}
        </div>
      : <div className="space-y-2 rounded-2xl border border-success/40 bg-success/5 p-4">
          <h2 className="text-base font-bold">יש עדכון להריץ ב Lovable</h2>
          {/* Publish first, then run: the published site must already hold the code that uses the new run. */}
          {publishPending && <p role="status" className="rounded-md border px-3 py-2 text-sm font-semibold" style={{ borderColor: '#f97316', color: '#c2410c' }}>שלב 1: לפרסם את הפרויקט ב Lovable. שלב 2: להריץ כאן.</p>}
          {/* In short: what this run does, then exactly what it includes, and what is left over from earlier runs. */}
          {!noTracker && <div className="space-y-1.5 rounded-md bg-background px-3 py-2 text-xs">
            <p className="font-semibold">מה ההרצה הזאת עושה</p>
            <ul className="list-inside list-disc space-y-0.5">
              {pendingMigrations.map(n => whatOf(n)).filter(Boolean).map((w, i) => <li key={i}>{w}</li>)}
              {pendingFunctions.length > 0 && <li>עדכון {pendingFunctions.length === 1 ? 'פונקציית שרת אחת' : `${pendingFunctions.length} פונקציות שרת`} לגרסה החדשה, כדי שהשינויים יפעלו גם מאחורי הקלעים</li>}
            </ul>
            <p className="pt-1 font-semibold">כלולים בהרצה ({pendingMigrations.length + pendingFunctions.length})</p>
            {pendingMigrations.length > 0 && <p className="text-muted-foreground">מיגרציות ({pendingMigrations.length}): <span dir="ltr">{pendingMigrations.join(', ')}</span></p>}
            {pendingFunctions.length > 0 && <p className="text-muted-foreground">פונקציות ({pendingFunctions.length}): <span dir="ltr">{pendingFunctions.join(', ')}</span></p>}
            {(leftoverMigrations.length > 0 || staleFunctions.length > 0)
              ? <p className="pt-1 font-semibold text-amber-700">מהרצות קודמות: {[leftoverMigrations.length ? `${leftoverMigrations.length === 1 ? 'מיגרציה אחת' : `${leftoverMigrations.length} מיגרציות`} שלא הושלמו` : '', staleFunctions.length ? `${staleFunctions.length === 1 ? 'פונקציה אחת שרצה' : `${staleFunctions.length} פונקציות שרצו`} לפני פרסום האתר ועוד לא בגרסה החדשה` : ''].filter(Boolean).join(', ')}. הן כלולות שוב בהרצה הזאת.</p>
              : <p className="pt-1 text-muted-foreground">אין הרצות קודמות שנשארו פתוחות.</p>}
          </div>}
          {overdue
            ? <Button className="h-12 w-full text-base font-semibold hover:opacity-90" style={ORANGE_BUTTON} onClick={() => void copy()}><Copy className="h-5 w-5" />עברו 3 דקות: העתקה והרצה שוב</Button>
            : step === 'running'
            ? <div role="status" className="flex h-12 w-full items-center justify-center gap-2 rounded-md border border-success/40 bg-background text-base font-semibold text-success"><Loader2 className="h-5 w-5 animate-spin" aria-hidden />ממתינה לסיום ההרצה ב Lovable</div>
            : step === 'copied'
              ? <Button className="h-12 w-full text-base font-semibold hover:opacity-90" style={RED_BUTTON} onClick={ran}><Rocket className="h-5 w-5" />הרצתי ב Lovable</Button>
              : <Button className="h-12 w-full bg-success text-base text-success-foreground hover:bg-success/90" onClick={() => void copy()}><Copy className="h-5 w-5" />העתקה</Button>}
          <p className="text-xs text-muted-foreground">{overdue ? 'הפריטים שלמטה עוד לא סומנו. מעתיקים, מדביקים ב Lovable ושולחים; הדף ממשיך לבדוק לבד.' : step === 'running' ? 'הדף בודק לבד ויתעדכן ברגע שההרצה תסתיים.' : step === 'copied' ? 'אחרי ששלחת ב Lovable, לוחצים כאן.' : 'מדביקים ב Lovable ושולחים.'}</p>
          {/* What is still missing, by name, so a run that ended in Lovable with one part not applied is clear right away. */}
          {step === 'running' && <div className="space-y-1 rounded-md bg-background px-3 py-2 text-xs">
            <p className="font-semibold">עדיין לא סומנו כמעודכנים ({pendingMigrations.length + pendingFunctions.length}):</p>
            <ul className="list-inside list-disc text-muted-foreground" dir="ltr">{[...pendingMigrations, ...pendingFunctions].map(n => <li key={n}>{n}</li>)}</ul>
          </div>}
          {/* When the browser blocks copying: the text itself, selected, to copy by hand. */}
          {manual && <textarea dir="ltr" readOnly value={prompt} rows={4} aria-label="הטקסט להדבקה ב Lovable" className="w-full rounded-md border bg-background p-2 text-xs" onFocus={e => e.currentTarget.select()} autoFocus />}
          {manual && step !== 'copied' && step !== 'running' && <button type="button" onClick={() => keep({ prompt, step: 'copied', at: Date.now() })} className="text-xs text-primary hover:underline">העתקתי ידנית</button>}
          {step && !overdue && <button type="button" onClick={() => void copy()} className="text-xs text-primary hover:underline">העתקה שוב</button>}
        </div>}
  </section>;
}
