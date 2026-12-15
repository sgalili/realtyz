import { Bot, Plus } from 'lucide-react';
import { IdentityAvatar } from '@/components/campaigns/IdentityAvatar';
import { usePlatformSettings } from '@/hooks/usePlatformSettings';
import { ritaIdentityFor, ritaIdentitySaved } from '@/lib/ritaIdentity';
import type { RitaMode } from '@/lib/ritaMode';
import { cn } from '@/lib/utils';

/**
 * The Rita automation button face everywhere: a robot by default, Rita's photo for "בשם ריטה",
 * the personal WhatsApp photo for "בשמי". With showPlus (the client card toolbar) the corner tells the mode:
 * a plus when off, a small orange robot in semi automatic, a green robot in full automatic (no background or frame); the face is then the
 * chosen identity (the default is "בשמי"), and the robot only when off.
 */
export function RitaAutomationIcon({ mode, scopes = [], className, iconClassName, plusClassName = 'bg-background text-current', showPlus = false }: { showPlus?: boolean; mode: RitaMode; scopes?: string[]; className?: string; iconClassName?: string; plusClassName?: string }) {
  const { settings } = usePlatformSettings();
  const identity = mode === 'off' ? null : showPlus ? ritaIdentityFor(settings.extra, scopes) : ritaIdentitySaved(settings.extra, scopes);
  return (
    <span className={cn('relative inline-flex shrink-0', className)} data-rita-identity={identity ?? 'none'}>
      {identity
        ? <IdentityAvatar who={identity} className={cn(showPlus ? 'h-[30px] w-[30px]' : 'h-[23px] w-[23px]', 'shrink-0 rounded-full object-cover', showPlus ? undefined : iconClassName)} />
        : <Bot className={cn('h-[23px] w-[23px]', iconClassName)} strokeWidth={1.8} aria-hidden />}
      {showPlus && mode === 'off' && <Plus aria-hidden="true" className={cn('tool-plus absolute -right-1.5 -top-1.5 h-3.5 w-3.5 rounded-full', plusClassName)} strokeWidth={3} />}
      {showPlus && mode !== 'off' && <Bot aria-hidden="true" data-rita-mode-dot={mode} className={cn('absolute -right-2 -top-2 h-3.5 w-3.5', mode === 'autopilot' ? 'text-[#00e640]' : 'text-[#f97316]')} strokeWidth={2.6} />}
    </span>
  );
}
