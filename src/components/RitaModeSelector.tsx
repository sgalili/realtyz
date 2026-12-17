import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ActivityModeCubes } from '@/components/campaigns/ActivityModeCubes';
import { usePlatformSettings } from '@/hooks/usePlatformSettings';
import { RITA_MODE_LABEL, type RitaMode } from '@/lib/ritaMode';
import { ritaIdentityFor, ritaIdentityPatch } from '@/lib/ritaIdentity';
import type { ActivityChoice, ActivityMode } from '@/lib/activityMode';
import { cn } from '@/lib/utils';
import { usePersonalWhatsAppSetup } from '@/components/profile/PersonalWhatsAppSubscriptionCard';
import { PersonalWhatsAppGate } from '@/components/profile/PersonalWhatsAppGate';

const TO_CUBE: Record<RitaMode, ActivityMode> = { off: 'alert', semi: 'semi', autopilot: 'auto' };
const FROM_CUBE: Record<ActivityMode, RitaMode> = { alert: 'off', semi: 'semi', auto: 'autopilot' };

/**
 * Rita's mode wherever it is set (chats, client cards, campaigns, scans): the same three cubes as campaigns,
 * and for semi and auto the "בשמי / בשם ריטה" choice, saved per scope in the workspace settings.
 */
export function RitaModeSelector({ value, onChange, disabled, className, label = 'מצב ריטה', showCurrent = false, identityScopes = [], resolveScope }: { value: RitaMode; onChange: (mode: RitaMode) => void | Promise<unknown>; disabled?: boolean; className?: string; size?: 'sm' | 'md' | 'lg'; label?: string; showCurrent?: boolean; hints?: Partial<Record<RitaMode, string>>; identityScopes?: string[]; /** Where the identity is saved when it is not known yet (a client card created on the first change). */ resolveScope?: () => Promise<string> }) {
  const { settings, update } = usePlatformSettings();
  const scope = identityScopes[0] ?? 'workspace';
  // "בשמי" goes out from the personal WhatsApp; until it is connected Rita answers in her name from the official number.
  const setup = usePersonalWhatsAppSetup();
  const personalOff = !!setup.data && setup.data.stage !== 'connected';
  const identity = personalOff ? 'rita' : ritaIdentityFor(settings.extra, identityScopes);
  const current: ActivityChoice = { mode: TO_CUBE[value], identity };
  const [draft, setDraft] = useState<ActivityChoice | null>(null);
  const [saving, setSaving] = useState(false);
  const shown = draft ?? current;
  const approve = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      if (draft.identity !== identity) await update(ritaIdentityPatch(settings.extra, identityScopes[0] ?? (resolveScope ? await resolveScope() : scope), draft.identity));
      if (FROM_CUBE[draft.mode] !== value) await Promise.resolve(onChange(FROM_CUBE[draft.mode]));
      setDraft(null);
    } catch { toast.error('השמירה נכשלה'); }
    finally { setSaving(false); }
  };
  return <div dir="rtl" className={cn('flex flex-col gap-2', className)}>
    {showCurrent && <p className="text-center text-base font-semibold">מצב נוכחי: {RITA_MODE_LABEL[value]}{value === 'off' ? '' : identity === 'rita' ? ' בשם ריטה' : ' בשמי'}</p>}
    {/* Every change waits here as a draft until the green approve button under the cubes saves it. */}
    <ActivityModeCubes compact label={label} disabled={disabled || saving} value={shown} selfOffer={personalOff ? <PersonalWhatsAppGate source="מענה בשמי מהוואטסאפ האישי" /> : undefined} onChange={next => setDraft(next.mode === current.mode && next.identity === current.identity ? null : next)} />
    {draft && <div className="flex justify-center gap-2 pt-1">
      <Button type="button" className="bg-success px-6 text-success-foreground hover:bg-success/90" disabled={saving} onClick={() => void approve()}>אישור השינוי (1)</Button>
      <Button type="button" variant="ghost" disabled={saving} onClick={() => setDraft(null)}>ביטול</Button>
    </div>}
  </div>;
}
