import { toast } from 'sonner';
import { ActivityModeCubes } from '@/components/campaigns/ActivityModeCubes';
import { usePlatformSettings } from '@/hooks/usePlatformSettings';
import { RITA_MODE_LABEL, type RitaMode } from '@/lib/ritaMode';
import { ritaIdentityFor, ritaIdentityPatch } from '@/lib/ritaIdentity';
import type { ActivityMode } from '@/lib/activityMode';
import { cn } from '@/lib/utils';

const TO_CUBE: Record<RitaMode, ActivityMode> = { off: 'alert', semi: 'semi', autopilot: 'auto' };
const FROM_CUBE: Record<ActivityMode, RitaMode> = { alert: 'off', semi: 'semi', auto: 'autopilot' };

/**
 * Rita's mode wherever it is set (chats, client cards, campaigns, scans): the same three cubes as campaigns,
 * and for semi and auto the "בשמי / בשם ריטה" choice, saved per scope in the workspace settings.
 */
export function RitaModeSelector({ value, onChange, disabled, className, label = 'מצב ריטה', showCurrent = false, identityScopes = [] }: { value: RitaMode; onChange: (mode: RitaMode) => void; disabled?: boolean; className?: string; size?: 'sm' | 'md' | 'lg'; label?: string; showCurrent?: boolean; hints?: Partial<Record<RitaMode, string>>; identityScopes?: string[] }) {
  const { settings, update } = usePlatformSettings();
  const scope = identityScopes[0] ?? 'workspace';
  const identity = ritaIdentityFor(settings.extra, identityScopes);
  return <div dir="rtl" className={cn('flex flex-col gap-2', className)}>
    {showCurrent && <p className="text-center text-base font-semibold">מצב נוכחי: {RITA_MODE_LABEL[value]}{value === 'off' ? '' : identity === 'rita' ? ' בשם ריטה' : ' בשמי'}</p>}
    <ActivityModeCubes compact label={label} disabled={disabled} value={{ mode: TO_CUBE[value], identity }} onChange={next => {
      if (FROM_CUBE[next.mode] !== value) onChange(FROM_CUBE[next.mode]);
      if (next.identity !== identity) void update(ritaIdentityPatch(settings.extra, scope, next.identity)).catch(() => toast.error('שמירת הבחירה נכשלה'));
    }} />
  </div>;
}
