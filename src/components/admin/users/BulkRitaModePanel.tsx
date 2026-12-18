import { useState } from 'react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { usePlatformSettings } from '@/hooks/usePlatformSettings';
import { Button } from '@/components/ui/button';
import { ActivityModeCubes } from '@/components/campaigns/ActivityModeCubes';
import { leadModePatch, type RitaMode } from '@/lib/ritaMode';
import type { ActivityChoice, ActivityMode } from '@/lib/activityMode';

const FROM_CUBE: Record<ActivityMode, RitaMode> = { alert: 'off', semi: 'semi', auto: 'autopilot' };
const digitsOf = (phone: string | null | undefined) => { const d = String(phone ?? '').replace(/\D/g, ''); return d.startsWith('0') ? `972${d.slice(1)}` : d; };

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
    setSaving(true);
    try {
      // Find each user's client card in my CRM by its digits, whatever format the phone was saved in; open one for whoever has none yet.
      const found = new Map<string, string>();
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from('leads').select('id, phone_number').eq('assigned_to', user.id).not('phone_number', 'is', null).order('id').range(from, from + 999);
        if (error) throw error;
        for (const l of data ?? []) { const d = digitsOf((l as { phone_number: string | null }).phone_number); if (d && !found.has(d)) found.set(d, (l as { id: string }).id); }
        if (!data || data.length < 1000) break;
      }
      const missing = [...new Map(withPhone.filter(a => !found.has(digitsOf(a.phone))).map(a => [digitsOf(a.phone), a])).values()];
      const rowOf = (a: Account) => ({ full_name: a.full_name?.trim() || 'משתמש', phone_number: `0${digitsOf(a.phone).slice(3)}`, workspace_owner_id: user.id, assigned_to: user.id, status: 'new', lead_stage: 'new' });
      for (let i = 0; i < missing.length; i += 100) {
        setProgress(`פותחת כרטיסים ${Math.min(i + 100, missing.length)}/${missing.length}`);
        const chunk = missing.slice(i, i + 100);
        const { data, error } = await supabase.from('leads').insert(chunk.map(rowOf) as never).select('id, phone_number');
        if (!error) { for (const l of data ?? []) found.set(digitsOf((l as { phone_number: string | null }).phone_number), (l as { id: string }).id); continue; }
        // One bad row must not stop the rest: open them one by one.
        for (const a of chunk) {
          const one = await supabase.from('leads').insert(rowOf(a) as never).select('id').maybeSingle();
          if (one.data) found.set(digitsOf(a.phone), (one.data as { id: string }).id);
        }
      }
      const ids = [...new Set(withPhone.map(a => found.get(digitsOf(a.phone))).filter((x): x is string => !!x))];
      const mode = FROM_CUBE[choice.mode];
      for (let i = 0; i < ids.length; i += 200) {
        const { error } = await supabase.from('leads').update(leadModePatch(mode) as never).in('id', ids.slice(i, i + 200));
        if (error) throw error;
        setProgress(`${Math.min(i + 200, ids.length)}/${ids.length}`);
      }
      // "בשמי" or "בשם ריטה" per client card, in one save.
      if (mode !== 'off') {
        const root = settings.extra?.['rita_identities'];
        const current = root && typeof root === 'object' && !Array.isArray(root) ? root as Record<string, unknown> : {};
        await update({ extra: { ...(settings.extra ?? {}), rita_identities: { ...current, ...Object.fromEntries(ids.map(id => [`lead:${id}`, choice.identity])) } } });
      }
      await qc.invalidateQueries();
      const left = withPhone.length - withPhone.filter(a => found.has(digitsOf(a.phone))).length;
      toast.success(`מצב המענה האוטומטי עודכן ל ${ids.length} משתמשים${left ? `, ${left} לא עודכנו` : ''}`);
      onDone();
    } catch (e) { console.error('[bulk-rita-mode]', e); toast.error(`עדכון מצב המענה נכשל: ${(e as { message?: string })?.message ?? 'שגיאה לא ידועה'}`); }
    finally { setSaving(false); setProgress(''); }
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
