import type { ReactNode } from 'react';
import { Bot } from 'lucide-react';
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

/** No frame anymore: the mode is told by the small robot in the corner. Kept for callers that still ask for a shadow. */
export function automationRingShadow(_mode: RitaMode | ActivityMode | AutomationMode | null | undefined): string {
  return 'none';
}

/**
 * Every image that stands for an automation (Rita, "בשמי", mode faces): the identity photo as a small square, with no frame.
 * The mode is the small robot in the top right corner: green for automatic, orange for semi automatic, none when off.
 * `badge={false}` leaves the corner to the caller. `size` is the photo in px.
 */
export function AutomationAvatar({ mode, who, src, size = 32, alt = '', title, className, children, badge = true }: {
  mode: RitaMode | ActivityMode | AutomationMode | null | undefined;
  /** The identity actually used: the personal WhatsApp photo ("self") or Rita / the official account ("rita"). */
  who?: 'self' | 'rita';
  src?: string | null;
  size?: number;
  alt?: string;
  title?: string;
  className?: string;
  children?: ReactNode;
  badge?: boolean;
}) {
  const m = toAutomationMode(mode);
  return (
    <span data-automation-avatar={m} title={title} className={cn('relative inline-flex shrink-0', className)} style={{ width: size, height: size }}>
      <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-md">
        {children ?? (who
          ? <IdentityAvatar who={who} className="h-full w-full shrink-0 rounded-none object-cover" />
          : src ? <img src={src} alt={alt} referrerPolicy="no-referrer" className="h-full w-full object-cover" /> : null)}
      </span>
      {badge && m !== 'off' && <Bot aria-hidden="true" data-rita-mode-dot={m} className="absolute -right-2 -top-2 h-3.5 w-3.5" style={{ color: m === 'auto' ? '#00e640' : '#f97316' }} strokeWidth={2.6} />}
    </span>
  );
}
