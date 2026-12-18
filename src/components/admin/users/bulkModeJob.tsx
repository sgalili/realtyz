import { useEffect, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { CheckCircle2, Loader2, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import type { RitaMode } from '@/lib/ritaMode';


const TOAST_ID = 'bulk-auto-reply-mode';
const STORE_KEY = 'toraff:bulk-auto-reply-job';
const BATCH = 500;

/** A bulk change kept on this device, so a refresh, leaving the app or a new version picks it up where it stopped. It stays until I close the finished line. */
export type Job = { user: string; owner: string; mode: RitaMode; identity: 'self' | 'rita'; phones: string[]; names: string[]; next: number; done: number; failed: number; finished?: boolean; stalled?: string; selfName?: string };

export const loadJob = (): Job | null => { try { const raw = window.localStorage.getItem(STORE_KEY); return raw ? JSON.parse(raw) as Job : null; } catch { return null; } };
export const saveJob = (job: Job | null) => { try { if (job) window.localStorage.setItem(STORE_KEY, JSON.stringify(job)); else window.localStorage.removeItem(STORE_KEY); } catch { /* storage full or blocked: the run still goes on */ } publish(); };

/** The progress line lives outside the panel, so closing the panel or leaving the page does not hide it. */
let running = false;
export const isRunning = () => running;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let snapshot = '';
const listeners = new Set<() => void>();
function publish() { const j = loadJob(); snapshot = j ? JSON.stringify({ n: j.next, t: j.phones.length, d: j.done, f: j.failed, e: !!j.finished, s: j.stalled ?? '', u: j.user, g: targetOf(j) }) : ''; listeners.forEach(l => l()); }
export const useJobState = () => { const raw = useSyncExternalStore(cb => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => snapshot, () => ''); return raw ? JSON.parse(raw) as { n: number; t: number; d: number; f: number; e: boolean; s: string; u: string; g: string } : null; };
/** "למצב מענה אוטומטי בשם ריטה" and so on, for the progress line and the result. */
const targetOf = (j: Job) => `${j.mode === 'autopilot' ? 'למצב מענה אוטומטי' : j.mode === 'semi' ? 'למצב מענה חצי אוטומטי' : 'למצב התראה בלבד'}${j.mode === 'off' ? '' : j.identity === 'rita' ? ' בשם ריטה' : j.selfName ? ` בשם ${j.selfName}` : ' בשמי'}`;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Runs (or resumes) the saved job batch by batch on the server; each batch also saves "בשמי" or "בשם ריטה". It never gives up: a stop is retried on its own. */
export async function runJob(qc: QueryClient) {
  if (running) return;
  let job = loadJob();
  if (!job || job.finished) { publish(); return; }
  running = true;
  if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
  const total = job.phones.length;
  const show = () => toast.loading(`מעדכנת ${targetOf(job!)} ${Math.min(job!.next, total)}/${total}`, { id: TOAST_ID, description: 'ממשיך גם אחרי יציאה מהדף או מהאפליקציה', duration: Infinity });
  const call = async (from: number, to: number) => {
    const { data, error } = await supabase.rpc('admin_bulk_lead_mode' as never, { _phones: job!.phones.slice(from, to), _names: job!.names.slice(from, to), _mode: job!.mode, _identity: job!.identity, _settings_owner: job!.owner } as never);
    if (error) throw new Error(error.code === 'PGRST202' || /admin_bulk_lead_mode/.test(error.message) ? 'צריך להריץ קודם את העדכון בדף ההרצות' : error.message);
    return ((data ?? []) as unknown[]).length;
  };
  try {
    if (job.stalled) { job = { ...job, stalled: undefined }; saveJob(job); }
    show();
    while (job.next < total) {
      const from: number = job.next; const to: number = Math.min(from + BATCH, total);
      let added = 0, missed = 0;
      try { added = await call(from, to); }
      catch (err) {
        if (/להריץ קודם/.test((err as Error).message) || !navigator.onLine) throw err;
        // A slow batch: again in smaller pieces, each tried three times before it is counted as not updated.
        for (let j = from; j < to; j += 100) {
          const end = Math.min(j + 100, to);
          for (let attempt = 0; ; attempt++) {
            try { added += await call(j, end); break; }
            catch (e) { if (!navigator.onLine) throw e; if (attempt >= 2) { missed += end - j; break; } await sleep(2000 * (attempt + 1)); }
          }
        }
      }
      void added; // duplicates make the card count larger than the people count, so the line counts people
      job = { ...job, next: to, done: job.done + (to - from) - missed, failed: job.failed + missed };
      saveJob(job);
      show();
      for (const k of ['platform-settings', 'admin-user-leads']) void qc.invalidateQueries({ queryKey: [k] });
    }
    job = { ...job, finished: true };
    saveJob(job);
    toast.dismiss(TOAST_ID);
    await qc.invalidateQueries();
  } catch (e) {
    console.error('[bulk-rita-mode]', e);
    const reason = (e as { message?: string })?.message ?? 'שגיאה לא ידועה';
    const fresh = loadJob();
    if (fresh) saveJob({ ...fresh, stalled: reason });
    toast.loading('עדכון מצב המענה נעצר לרגע, ממשיך אוטומטית', { id: TOAST_ID, description: undefined, duration: Infinity });
    retryTimer = setTimeout(() => { retryTimer = null; void runJob(qc); }, /להריץ קודם/.test(reason) ? 60_000 : 10_000);
  } finally {
    running = false;
  }
}

/** Mounted once for the whole app: resumes a saved change on load, on return to the app and when the connection is back. */
export function BulkModeRunner() {
  const qc = useQueryClient();
  const { user } = useAuth();
  useEffect(() => {
    if (!user?.id) return;
    const kick = () => { const job = loadJob(); if (job && job.user === user.id && !job.finished) void runJob(qc); else publish(); };
    kick();
    const onVisible = () => { if (document.visibilityState === 'visible') kick(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', kick);
    window.addEventListener('focus', kick);
    const watchdog = setInterval(kick, 30_000);
    return () => { document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('online', kick); window.removeEventListener('focus', kick); clearInterval(watchdog); };
  }, [qc, user?.id]);
  return null;
}

/** The line at the top of users management: progress while it runs, and the result until I close it. */
export function BulkModeProgress() {
  const st = useJobState();
  const { user } = useAuth();
  useEffect(() => { publish(); }, []);
  if (!st || st.u !== user?.id) return null;
  const count = `${Math.min(st.n, st.t)}/${st.t}`;
  if (st.e) return <div dir="rtl" role="status" className="flex items-center gap-2 rounded-xl border border-success/40 bg-success/10 px-3 py-2 text-sm font-medium text-success">
    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
    <span className="min-w-0 flex-1">{st.d} משתמשים עודכנו {st.g}{st.f ? `, ${st.f} לא עודכנו` : ''}</span>
    <button type="button" className="shrink-0 rounded-full p-1 text-muted-foreground hover:bg-muted" aria-label="סגירה" onClick={() => saveJob(null)}><X className="h-4 w-4" /></button>
  </div>;
  return <div dir="rtl" role="status" className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium ${st.s ? 'border-amber-500/40 bg-amber-500/10 text-amber-700' : 'border-success/40 bg-success/10 text-success'}`}>
    <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
    <span className="min-w-0 flex-1">{st.s ? `העדכון ${st.g} נעצר ב ${count}, ממשיך אוטומטית${/להריץ קודם/.test(st.s) ? ' אחרי ההרצה בדף ההרצות' : ''}` : `מעדכנת ${st.g} ${count}`}</span>
  </div>;
}

