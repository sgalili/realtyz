import { useEffect, useState, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { Loader2, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { Button } from '@/components/ui/button';
import { ActivityModeCubes } from '@/components/campaigns/ActivityModeCubes';
import type { RitaMode } from '@/lib/ritaMode';
import type { ActivityChoice, ActivityMode } from '@/lib/activityMode';

const FROM_CUBE: Record<ActivityMode, RitaMode> = { alert: 'off', semi: 'semi', auto: 'autopilot' };
const digitsOf = (phone: string | null | undefined) => { const d = String(phone ?? '').replace(/\D/g, ''); return d.startsWith('0') ? `972${d.slice(1)}` : d; };

const TOAST_ID = 'bulk-auto-reply-mode';
const STORE_KEY = 'toraff:bulk-auto-reply-job';
const BATCH = 100;

type Account = { id: string; full_name: string | null; phone: string | null };
/** A bulk change kept on this device, so a refresh or a new version picks it up where it stopped. */
type Job = { user: string; owner: string; mode: RitaMode; identity: 'self' | 'rita'; phones: string[]; names: string[]; next: number; done: number; failed: number };

const loadJob = (): Job | null => { try { const raw = window.localStorage.getItem(STORE_KEY); return raw ? JSON.parse(raw) as Job : null; } catch { return null; } };
const saveJob = (job: Job | null) => { try { if (job) window.localStorage.setItem(STORE_KEY, JSON.stringify(job)); else window.localStorage.removeItem(STORE_KEY); } catch { /* storage full or blocked: the run still goes on */ } };

/** The progress line lives outside the panel, so closing the panel does not hide it. */
let progressText = '';
let running = false;
const listeners = new Set<() => void>();
const setProgressText = (text: string) => { progressText = text; listeners.forEach(l => l()); };
const useProgressText = () => useSyncExternalStore(cb => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => progressText, () => progressText);

/** Runs (or resumes) the saved job batch by batch on the server; each batch also saves "בשמי" or "בשם ריטה". */
async function runJob(qc: QueryClient) {
  if (running) return;
  let job = loadJob();
  if (!job) return;
  running = true;
  const total = job.phones.length;
  const show = () => { const text = `${Math.min(job!.next, total)}/${total}`; setProgressText(text); toast.loading(`מעדכנת מצב מענה אוטומטי ${text}`, { id: TOAST_ID, description: 'אפשר לסגור את החלונית, השינוי ממשיך גם אחרי רענון', duration: Infinity }); };
  const call = async (from: number, to: number) => {
    const { data, error } = await supabase.rpc('admin_bulk_lead_mode' as never, { _phones: job!.phones.slice(from, to), _names: job!.names.slice(from, to), _mode: job!.mode, _identity: job!.identity, _settings_owner: job!.owner } as never);
    if (error) throw new Error(error.code === 'PGRST202' || /admin_bulk_lead_mode/.test(error.message) ? 'צריך להריץ קודם את העדכון בדף ההרצות' : error.message);
    return ((data ?? []) as unknown[]).length;
  };
  try {
    show();
    while (job.next < total) {
      const from = job.next, to = Math.min(from + BATCH, total);
      try { job.done += await call(from, to); }
      catch (err) {
        if (/להריץ קודם/.test((err as Error).message)) throw err;
        // A slow batch: once more in smaller pieces; whatever still fails is counted and skipped.
        for (let j = from; j < to; j += 20) {
          try { job.done += await call(j, Math.min(j + 20, to)); } catch { job.failed += Math.min(j + 20, to) - j; }
        }
      }
      job = { ...job, next: to };
      saveJob(job);
      show();
      if (job.next % 500 === 0) void qc.invalidateQueries({ queryKey: ['platform-settings'] });
    }
    saveJob(null);
    await qc.invalidateQueries();
    toast.success(`מצב המענה האוטומטי עודכן ל ${job.done} משתמשים${job.failed ? `, ${job.failed} לא עודכנו` : ''}`, { id: TOAST_ID, description: undefined, duration: 6000 });
  } catch (e) {
    console.error('[bulk-rita-mode]', e);
    toast.error(`עדכון מצב המענה נעצר: ${(e as { message?: string })?.message ?? 'שגיאה לא ידועה'}. הוא ימשיך מאותה נקודה בכניסה הבאה לדף.`, { id: TOAST_ID, description: undefined });
  } finally {
    running = false;
    setProgressText('');
  }
}

/** A line at the top of users management while the change runs; it resumes a stopped change on load. */
export function BulkModeProgress() {
  const text = useProgressText();
  const qc = useQueryClient();
  const { user } = useAuth();
  useEffect(() => { const job = loadJob(); if (job && user?.id && job.user === user.id) void runJob(qc); }, [qc, user?.id]);
  if (!text) return null;
  return <div dir="rtl" role="status" className="flex items-center gap-2 rounded-xl border border-success/40 bg-success/10 px-3 py-2 text-sm font-medium text-success">
    <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
    <span className="min-w-0 flex-1">מעדכנת מצב מענה אוטומטי {text}</span>
  </div>;
}

/** Automatic reply mode for many users at once: the same cubes as one card, saved on each user's client card in my CRM. */
export function BulkRitaModePanel({ accounts, onClose, onDone }: { accounts: Account[]; onClose: () => void; onDone: () => void }) {
  const { user } = useAuth();
  const owner = useActiveWorkspaceOwnerId() ?? user?.id ?? null;
  const qc = useQueryClient();
  const text = useProgressText();
  const [choice, setChoice] = useState<ActivityChoice | null>(null);
  const withPhone = [...new Map(accounts.filter(a => digitsOf(a.phone).length >= 11).map(a => [digitsOf(a.phone), a])).values()];
  const skipped = accounts.length - withPhone.length;
  const busy = !!text;

  const apply = () => {
    if (!choice || !user?.id || !owner || !withPhone.length) return;
    if (running || loadJob()) { toast.info('שינוי קודם עוד רץ, אפשר להתחיל חדש כשהוא מסתיים'); return; }
    saveJob({ user: user.id, owner, mode: FROM_CUBE[choice.mode], identity: choice.identity === 'self' ? 'self' : 'rita', phones: withPhone.map(a => a.phone ?? ''), names: withPhone.map(a => a.full_name ?? ''), next: 0, done: 0, failed: 0 });
    void runJob(qc);
    onDone();
  };

  return <div dir="rtl" className="relative space-y-3 rounded-2xl border bg-card p-3 shadow-sm">
    <button type="button" className="absolute left-2 top-2 rounded-full p-1 text-muted-foreground hover:bg-muted" aria-label="סגירה" onClick={onClose}><X className="h-4 w-4" /></button>
    <p className="text-base font-semibold">מצב מענה אוטומטי ל {accounts.length} נבחרים</p>
    <ActivityModeCubes compact label="אופן ההמשך בצ'אט עם כל אחד מהם" disabled={busy} value={choice ?? { mode: 'semi', identity: 'rita' }} onChange={setChoice} />
    {choice && choice.mode !== 'alert' && <p className="text-xs text-muted-foreground">המענה יוצא מאותו וואטסאפ שאליו הם כתבו. הזמנות ותזכורות מכאן יוצאות מהוואטסאפ הרשמי של TORAFF{choice.identity === 'rita' ? ', בשם ריטה' : ', בשמך'}.</p>}
    {skipped > 0 && <p className="text-xs text-muted-foreground">{skipped} בלי מספר טלפון לא יעודכנו</p>}
    {choice && <div className="flex justify-center gap-2">
      <Button type="button" className="bg-success px-6 text-success-foreground hover:bg-success/90" disabled={busy || !withPhone.length} onClick={apply}>{busy ? `מעדכנת ${text}` : `אישור השינוי (${withPhone.length})`}</Button>
      <Button type="button" variant="ghost" disabled={busy} onClick={() => setChoice(null)}>ביטול</Button>
    </div>}
  </div>;
}
