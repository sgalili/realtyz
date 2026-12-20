import { Bot, Plus } from 'lucide-react';
import { AutomationAvatar, AUTOMATION_MODE_COLOR, toAutomationMode } from '@/components/AutomationAvatar';
import { usePlatformSettings } from '@/hooks/usePlatformSettings';
import { ritaIdentityFor, ritaIdentitySaved } from '@/lib/ritaIdentity';
import type { RitaMode } from '@/lib/ritaMode';
import { cn } from '@/lib/utils';

/**
 * The Rita automation button face everywhere: a robot by default, Rita's photo for "בשם ריטה",
 * the personal WhatsApp photo for "בשמי". When on, the face is a square in the shared automation frame
 * (2px white, 2px green for automatic / orange for semi automatic). With showPlus (the client card toolbar) the corner
 * also tells the mode: a plus when off, a small orange robot in semi automatic, a green robot in full automatic; the face is then the
 * chosen identity (the default is "בשמי"), and the bare robot only when off. frameOff frames the off robot too (grey).
 */
export function RitaAutomationIcon({ mode, scopes = [], className, iconClassName, plusClassName = 'text-current', showPlus = false, size, frameOff = false }: { showPlus?: boolean; mode: RitaMode; scopes?: string[]; className?: string; iconClassName?: string; plusClassName?: string; size?: number; frameOff?: boolean }) {
  const { settings } = usePlatformSettings();
  const identity = mode === 'off' ? null : showPlus ? ritaIdentityFor(settings.extra, scopes) : ritaIdentitySaved(settings.extra, scopes);
  const framed = mode !== 'off' || frameOff;
  const frameSize = size ?? (showPlus ? 32 : 26);
  return (
    <span className={cn('relative inline-flex shrink-0', className)} data-rita-identity={identity ?? 'none'}>
      {framed
        ? <AutomationAvatar mode={mode} who={identity ?? undefined} size={frameSize}>
          {identity ? undefined : <Bot className="h-[85%] w-[85%]" style={{ color: mode === 'off' ? '#64748b' : AUTOMATION_MODE_COLOR[toAutomationMode(mode)] }} strokeWidth={1.8} aria-hidden />}
        </AutomationAvatar>
        : <Bot className={cn('h-[23px] w-[23px]', iconClassName)} strokeWidth={1.8} aria-hidden />}
      {showPlus && mode === 'off' && <Plus aria-hidden="true" className={cn('tool-plus absolute -right-1.5 -top-1.5 h-3.5 w-3.5 rounded-full', plusClassName)} strokeWidth={3} />}
      {showPlus && mode !== 'off' && <Bot aria-hidden="true" data-rita-mode-dot={mode} className={cn('absolute -right-2 -top-2 h-3.5 w-3.5', mode === 'autopilot' ? 'text-[#00e640]' : 'text-[#f97316]')} strokeWidth={2.6} />}
    </span>
  );
}
