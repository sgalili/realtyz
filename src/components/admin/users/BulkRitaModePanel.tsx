import { useState } from 'react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { Button } from '@/components/ui/button';
import { ActivityModeCubes } from '@/components/campaigns/ActivityModeCubes';
import type { RitaMode } from '@/lib/ritaMode';
import type { ActivityChoice, ActivityMode } from '@/lib/activityMode';
import { isRunning, loadJob, runJob, saveJob, useJobState } from './bulkModeJob';
export { BulkModeProgress } from './bulkModeJob';

const FROM_CUBE: Record<ActivityMode, RitaMode> = { alert: 'off', semi: 'semi', auto: 'autopilot' };
const digitsOf = (phone: string | null | undefined) => { const d = String(phone ?? '').replace(/\D/g, ''); return d.startsWith('0') ? `972${d.slice(1)}` : d; };

type Account = { id: string; full_name: string | null; phone: string | null };

/** Automatic reply mode for many users at once: the same cubes as one card, saved on each user's client card in my CRM. */
export function BulkRitaModePanel({ accounts, onClose, onDone }: { accounts: Account[]; onClose: () => void; onDone: () => void }) {
  const { user } = useAuth();
  const owner = useActiveWorkspaceOwnerId() ?? user?.id ?? null;
  const qc = useQueryClient();
  const st = useJobState();
  const [choice, setChoice] = useState<ActivityChoice | null>(null);
  const withPhone = [...new Map(accounts.filter(a => digitsOf(a.phone).length >= 11).map(a => [digitsOf(a.phone), a])).values()];
  const skipped = accounts.length - withPhone.length;
  const busy = !!st && !st.e;
  const text = st ? `${Math.min(st.n, st.t)}/${st.t}` : '';

  const apply = () => {
    if (!choice || !user?.id || !owner || !withPhone.length) return;
    const prev = loadJob();
    if (isRunning() || (prev && !prev.finished)) { toast.info('שינוי קודם עוד רץ, אפשר להתחיל חדש כשהוא מסתיים'); return; }
    saveJob({ user: user.id, owner, mode: FROM_CUBE[choice.mode], identity: choice.identity === 'self' ? 'self' : 'rita', phones: withPhone.map(a => a.phone ?? ''), names: withPhone.map(a => a.full_name ?? ''), next: 0, done: 0, failed: 0, selfName: String(user.user_metadata?.full_name ?? '').trim() || undefined });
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
