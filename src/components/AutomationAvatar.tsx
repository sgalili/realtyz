import type { ReactNode } from 'react';
import { IdentityAvatar } from '@/components/campaigns/IdentityAvatar';
import type { ActivityMode } from '@/lib/activityMode';
import type { RitaMode } from '@/lib/ritaMode';
import { cn } from '@/lib/utils';

export type AutomationMode = 'auto' | 'semi' | 'off';

/** Green for automatic, orange for semi automatic, a neutral grey for alert only / off. */
export const AUTOMATION_MODE_COLOR: Record<AutomationMode, string> = { auto: '#16a34a', semi: '#f97316', off: '#94a3b8' };

export function toAutomationMode(mode: RitaMode | ActivityMode | AutomationMode | null | undefined): AutomationMode {
  if (mode === 'autopilot' || mode === 'auto') return 'auto';
  if (mode === 'semi') return 'semi';
  return 'off';
}

/** The same frame as a box shadow, for places that cannot wrap the image: 2px white, then 2px in the mode color. */
export function automationRingShadow(mode: RitaMode | ActivityMode | AutomationMode | null | undefined): string {
  return `0 0 0 2px #fff, 0 0 0 4px ${AUTOMATION_MODE_COLOR[toAutomationMode(mode)]}`;
}

/**
 * Every image that stands for an automation (Rita, "בשמי", the robot, mode faces) is a square:
 * the identity photo, a 2px white gap, then a 2px border in the mode color. `size` is the whole frame in px.
 */
export function AutomationAvatar({ mode, who, src, size = 32, alt = '', title, className, children }: {
  mode: RitaMode | ActivityMode | AutomationMode | null | undefined;
  /** The identity actually used: the personal WhatsApp photo ("self") or Rita / the official account ("rita"). */
  who?: 'self' | 'rita';
  src?: string | null;
  size?: number;
  alt?: string;
  title?: string;
  className?: string;
  children?: ReactNode;
}) {
  const m = toAutomationMode(mode);
  return (
    <span
      data-automation-avatar={m}
      title={title}
      className={cn('inline-flex shrink-0 items-center justify-center rounded-md border-2 border-solid bg-white p-[2px]', className)}
      style={{ width: size, height: size, borderColor: AUTOMATION_MODE_COLOR[m] }}
    >
      <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-[2px]">
        {children ?? (who
          ? <IdentityAvatar who={who} className="h-full w-full shrink-0 rounded-none object-cover" />
          : src ? <img src={src} alt={alt} referrerPolicy="no-referrer" className="h-full w-full object-cover" /> : null)}
      </span>
    </span>
  );
}
