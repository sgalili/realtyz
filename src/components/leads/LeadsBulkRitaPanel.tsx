import { useState } from 'react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ActivityModeCubes } from '@/components/campaigns/ActivityModeCubes';
import { usePlatformSettings } from '@/hooks/usePlatformSettings';
import { usePersonalWhatsAppSetup } from '@/components/profile/PersonalWhatsAppSubscriptionCard';
import { PersonalWhatsAppGate } from '@/components/profile/PersonalWhatsAppGate';
import { supabase } from '@/integrations/supabase/client';
import { leadModePatch, type RitaMode } from '@/lib/ritaMode';
import type { ActivityChoice, ActivityMode } from '@/lib/activityMode';

const FROM_CUBE: Record<ActivityMode, RitaMode> = { alert: 'off', semi: 'semi', auto: 'autopilot' };

/**
 * Rita's mode for many clients at once, with the same cubes as one client card: alerts only, semi or full auto, in my
 * name (my personal WhatsApp) or in Rita's (her WhatsApp). Saved on every selected card after the green approval.
 */
export function LeadsBulkRitaPanel({ ids, onClose, onDone }: { ids: string[]; onClose: () => void; onDone: () => void }) {
  const qc = useQueryClient();
  const { settings, update } = usePlatformSettings();
  const setup = usePersonalWhatsAppSetup();
  const personalOff = !!setup.data && setup.data.stage !== 'connected';
  const [choice, setChoice] = useState<ActivityChoice | null>(null);
  const [busy, setBusy] = useState(false);

  const apply = async () => {
    if (!choice || !ids.length) return;
    setBusy(true);
    try {
      const patch = leadModePatch(FROM_CUBE[choice.mode]);
      for (let i = 0; i < ids.length; i += 200) {
        const { error } = await supabase.from('leads').update(patch as never).in('id', ids.slice(i, i + 200));
        if (error) throw error;
      }
      if (choice.mode !== 'alert') {
        const extra = (settings.extra ?? {}) as Record<string, unknown>;
        const root = extra.rita_identities && typeof extra.rita_identities === 'object' ? extra.rita_identities as Record<string, unknown> : {};
        const identity = personalOff ? 'rita' : choice.identity;
        await update({ extra: { ...extra, rita_identities: { ...root, ...Object.fromEntries(ids.map(id => [`lead:${id}`, identity])) } } } as never);
      }
      toast.success(`אופן הפעילות עודכן ל ${ids.length} ${ids.length === 1 ? 'לקוח' : 'לקוחות'}`);
      await qc.invalidateQueries();
      onDone();
    } catch { toast.error('העדכון נכשל'); }
    finally { setBusy(false); }
  };

  return <div dir="rtl" className="relative space-y-3 rounded-2xl border bg-card p-3 shadow-sm">
    <button type="button" className="absolute left-2 top-2 rounded-full p-1 text-muted-foreground hover:bg-muted" aria-label="סגירה" onClick={onClose}><X className="h-4 w-4" /></button>
    <p className="text-base font-semibold">אופן הפעילות של ריטה ל {ids.length} נבחרים</p>
    <ActivityModeCubes compact label="אופן הפעילות מול כל אחד מהם" disabled={busy} value={choice ?? { mode: 'semi', identity: personalOff ? 'rita' : 'self' }}
      selfOffer={personalOff ? <PersonalWhatsAppGate source="מענה בשמי מהוואטסאפ האישי" /> : undefined} onChange={setChoice} />
    {choice && <div className="flex justify-center gap-2">
      <Button type="button" className="bg-success px-6 text-success-foreground hover:bg-success/90" disabled={busy} onClick={() => void apply()}>{busy ? 'מעדכנת' : `אישור השינוי (${ids.length})`}</Button>
      <Button type="button" variant="ghost" disabled={busy} onClick={() => setChoice(null)}>ביטול</Button>
    </div>}
  </div>;
}
