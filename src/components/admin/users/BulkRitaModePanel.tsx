import { useState, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { usePlatformSettings } from '@/hooks/usePlatformSettings';
import { Button } from '@/components/ui/button';
import { ActivityModeCubes } from '@/components/campaigns/ActivityModeCubes';
import type { RitaMode } from '@/lib/ritaMode';
import type { ActivityChoice, ActivityMode } from '@/lib/activityMode';

const FROM_CUBE: Record<ActivityMode, RitaMode> = { alert: 'off', semi: 'semi', auto: 'autopilot' };
const digitsOf = (phone: string | null | undefined) => { const d = String(phone ?? '').replace(/\D/g, ''); return d.startsWith('0') ? `972${d.slice(1)}` : d; };

const TOAST_ID = 'bulk-auto-reply-mode';

/** The running bulk change lives outside the panel, so closing the panel does not hide its progress. */
let job = '';
const listeners = new Set<() => void>();
const setJob = (text: string) => { job = text; listeners.forEach(l => l()); };
const useBulkJob = () => useSyncExternalStore(cb => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => job, () => job);

/** A quiet line at the top of users management while the change runs, until it ends. */
export function BulkModeProgress() {
  const text = useBulkJob();
  if (!text) return null;
  return <div dir="rtl" role="status" className="flex items-center gap-2 rounded-xl border border-success/40 bg-success/10 px-3 py-2 text-sm font-medium text-success">
    <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
    <span className="min-w-0 flex-1">מעדכנת מצב מענה אוטומטי {text}</span>
  </div>;
}

type Account = { id: string; full_name: string | null; phone: string | null };

/** Rita's mode for many users at once: the same cubes as one card, saved on each user's client card in my CRM. */
export function BulkRitaModePanel({ accounts, onClose, onDone }: { accounts: Account[]; onClose: () => void; onDone: () => void }) {
  const { user } = useAuth();
  const { settings, update } = usePlatformSettings();
  const qc = useQueryClient();
  const [choice, setChoice] = useState<ActivityChoice | null>(null);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState('');
  const withPhone = accounts.filter(a => digitsOf(a.phone).length >= 11);
  const skipped = accounts.length - withPhone.length;

  const apply = async () => {
    if (!choice || !user?.id || !withPhone.length) return;
    if (job) { toast.info('שינוי קודם עוד רץ, אפשר להתחיל חדש כשהוא מסתיים'); return; }
    setSaving(true);
    try {
      const mode = FROM_CUBE[choice.mode];
      // A toast that stays on screen on any page until the change is done.
      const show = (text: string) => { setProgress(text); setJob(text); toast.loading(`מעדכנת מצב מענה אוטומטי ${text}`, { id: TOAST_ID, description: 'אפשר לסגור את החלונית, השינוי ממשיך ברקע', duration: Infinity }); };
      show(`ל ${withPhone.length} משתמשים`);
      // On the server, in small batches so none hits the server's time limit; each batch is saved as it ends.
      // The client cards it opens are quiet (no new lead alerts or messages).
      const call = async (part: Account[]) => {
        const { data, error } = await supabase.rpc('admin_bulk_lead_mode' as never, { _phones: part.map(a => a.phone ?? ''), _names: part.map(a => a.full_name ?? ''), _mode: mode } as never);
        if (error) throw new Error(error.code === 'PGRST202' || /admin_bulk_lead_mode/.test(error.message) ? 'צריך להריץ קודם את העדכון בדף ההרצות' : error.message);
        return ((data ?? []) as { lead_id: string }[]).map(r => r.lead_id);
      };
      const ids: string[] = [];
      let failed = 0;
      const BATCH = 100;
      for (let i = 0; i < withPhone.length; i += BATCH) {
        const part = withPhone.slice(i, i + BATCH);
        try { ids.push(...await call(part)); }
        catch (err) {
          if (/להריץ קודם/.test((err as Error).message)) throw err;
          // A slow batch: once more in smaller pieces, and whatever still fails is counted and skipped.
          for (let j = 0; j < part.length; j += 20) {
            try { ids.push(...await call(part.slice(j, j + 20))); } catch { failed += part.slice(j, j + 20).length; }
          }
        }
        show(`${Math.min(i + BATCH, withPhone.length)}/${withPhone.length}`);
      }
      // "בשמי" or "בשם ריטה" per client card, in one save.
      if (mode !== 'off') {
        const root = settings.extra?.['rita_identities'];
        const current = root && typeof root === 'object' && !Array.isArray(root) ? root as Record<string, unknown> : {};
        await update({ extra: { ...(settings.extra ?? {}), rita_identities: { ...current, ...Object.fromEntries(ids.map(id => [`lead:${id}`, choice.identity])) } } });
      }
      await qc.invalidateQueries();
      const left = failed;
      toast.success(`מצב המענה האוטומטי עודכן ל ${ids.length} משתמשים${left > 0 ? `, ${left} לא עודכנו` : ''}`, { id: TOAST_ID, description: undefined });
      onDone();
    } catch (e) { console.error('[bulk-rita-mode]', e); toast.error(`עדכון מצב המענה נכשל: ${(e as { message?: string })?.message ?? 'שגיאה לא ידועה'}`, { id: TOAST_ID, description: undefined }); }
    finally { setSaving(false); setProgress(''); setJob(''); }
  };

  return <div dir="rtl" className="relative space-y-3 rounded-2xl border bg-card p-3 shadow-sm">
    <button type="button" className="absolute left-2 top-2 rounded-full p-1 text-muted-foreground hover:bg-muted" aria-label="סגירה" onClick={onClose}><X className="h-4 w-4" /></button>
    <p className="text-base font-semibold">מצב מענה אוטומטי ל {accounts.length} נבחרים</p>
    <ActivityModeCubes compact label="אופן ההמשך בצ'אט עם כל אחד מהם" disabled={saving} value={choice ?? { mode: 'semi', identity: 'rita' }} onChange={setChoice} />
    {choice && choice.mode !== 'alert' && <p className="text-xs text-muted-foreground">המענה יוצא מאותו וואטסאפ שאליו הם כתבו. הזמנות ותזכורות מכאן יוצאות מהוואטסאפ הרשמי של TORAFF{choice.identity === 'rita' ? ', בשם ריטה' : ', בשמך'}.</p>}
    {skipped > 0 && <p className="text-xs text-muted-foreground">{skipped} בלי מספר טלפון לא יעודכנו</p>}
    {choice && <div className="flex justify-center gap-2">
      <Button type="button" className="bg-success px-6 text-success-foreground hover:bg-success/90" disabled={saving || !withPhone.length} onClick={() => void apply()}>{saving ? `מעדכנת ${progress}` : `אישור השינוי (${withPhone.length})`}</Button>
      <Button type="button" variant="ghost" disabled={saving} onClick={() => setChoice(null)}>ביטול</Button>
    </div>}
  </div>;
}
