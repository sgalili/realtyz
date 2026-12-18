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
  const withPhone = accounts.filter(a => digitsOf(a.phone).length >= 11);
  const skipped = accounts.length - withPhone.length;

  const apply = async () => {
    if (!choice || !user?.id || !withPhone.length) return;
    setSaving(true);
    try {
      // Find each user's client card in my CRM; open one for whoever has none yet.
      const variants = [...new Set(withPhone.flatMap(a => { const intl = digitsOf(a.phone); return [intl, `0${intl.slice(3)}`, `+${intl}`]; }))];
      const found = new Map<string, string>();
      for (let i = 0; i < variants.length; i += 300) {
        const { data, error } = await supabase.from('leads').select('id, phone_number').eq('assigned_to', user.id).in('phone_number', variants.slice(i, i + 300));
        if (error) throw error;
        for (const l of data ?? []) found.set(digitsOf((l as { phone_number: string | null }).phone_number), (l as { id: string }).id);
      }
      const missing = withPhone.filter(a => !found.has(digitsOf(a.phone)));
      for (let i = 0; i < missing.length; i += 100) {
        const rows = missing.slice(i, i + 100).map(a => ({ full_name: a.full_name?.trim() || 'משתמש', phone_number: a.phone, workspace_owner_id: user.id, assigned_to: user.id, status: 'new', lead_stage: 'new' }));
        const { data, error } = await supabase.from('leads').insert(rows as never).select('id, phone_number');
        if (error) throw error;
        for (const l of data ?? []) found.set(digitsOf((l as { phone_number: string | null }).phone_number), (l as { id: string }).id);
      }
      const ids = [...new Set(withPhone.map(a => found.get(digitsOf(a.phone))).filter((x): x is string => !!x))];
      const mode = FROM_CUBE[choice.mode];
      for (let i = 0; i < ids.length; i += 200) {
        const { error } = await supabase.from('leads').update(leadModePatch(mode) as never).in('id', ids.slice(i, i + 200));
        if (error) throw error;
      }
      // "בשמי" or "בשם ריטה" per client card, in one save.
      if (mode !== 'off') {
        const root = settings.extra?.['rita_identities'];
        const current = root && typeof root === 'object' && !Array.isArray(root) ? root as Record<string, unknown> : {};
        await update({ extra: { ...(settings.extra ?? {}), rita_identities: { ...current, ...Object.fromEntries(ids.map(id => [`lead:${id}`, choice.identity])) } } });
      }
      await qc.invalidateQueries();
      toast.success(`מצב ריטה עודכן ל ${ids.length} משתמשים`);
      onDone();
    } catch { toast.error('עדכון מצב ריטה נכשל'); }
    finally { setSaving(false); }
  };

  return <div dir="rtl" className="relative space-y-3 rounded-2xl border bg-card p-3 shadow-sm">
    <button type="button" className="absolute left-2 top-2 rounded-full p-1 text-muted-foreground hover:bg-muted" aria-label="סגירה" onClick={onClose}><X className="h-4 w-4" /></button>
    <p className="text-base font-semibold">מצב ריטה ל {accounts.length} נבחרים</p>
    <ActivityModeCubes compact label="אופן ההמשך בצ'אט עם כל אחד מהם" disabled={saving} value={choice ?? { mode: 'semi', identity: 'rita' }} onChange={setChoice} />
    {skipped > 0 && <p className="text-xs text-muted-foreground">{skipped} בלי מספר טלפון לא יעודכנו</p>}
    {choice && <div className="flex justify-center gap-2">
      <Button type="button" className="bg-success px-6 text-success-foreground hover:bg-success/90" disabled={saving || !withPhone.length} onClick={() => void apply()}>{saving ? 'מעדכנת…' : `אישור השינוי (${withPhone.length})`}</Button>
      <Button type="button" variant="ghost" disabled={saving} onClick={() => setChoice(null)}>ביטול</Button>
    </div>}
  </div>;
}
