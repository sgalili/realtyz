import { Bot } from 'lucide-react';
import { AutomationAvatar, AUTOMATION_MODE_COLOR, toAutomationMode } from '@/components/AutomationAvatar';
import { usePlatformSettings } from '@/hooks/usePlatformSettings';
import { ritaIdentityFor, ritaIdentitySaved } from '@/lib/ritaIdentity';
import type { RitaMode } from '@/lib/ritaMode';
import { cn } from '@/lib/utils';

/**
 * The Rita automation button face everywhere: a robot by default, Rita's photo for "בשם ריטה",
 * the personal WhatsApp photo for "בשמי". No frame: when on, a small robot in the top right corner tells the mode
 * (green automatic, orange semi automatic). When off, only the bare robot, with no photo and nothing in the corner.
 */
export function RitaAutomationIcon({ mode, scopes = [], className, iconClassName, plusClassName: _plusClassName, showPlus = false, size, frameOff = false }: { showPlus?: boolean; mode: RitaMode; scopes?: string[]; className?: string; iconClassName?: string; plusClassName?: string; size?: number; frameOff?: boolean }) {
  const { settings } = usePlatformSettings();
  const identity = mode === 'off' ? null : showPlus ? ritaIdentityFor(settings.extra, scopes) : ritaIdentitySaved(settings.extra, scopes);
  // Off: only the bare robot, no photo and nothing in the corner.
  const framed = mode !== 'off';
  void frameOff;
  const frameSize = size ?? (showPlus ? 32 : 26);
  return (
    <span className={cn('relative inline-flex shrink-0', className)} data-rita-identity={identity ?? 'none'}>
      {framed
        ? <AutomationAvatar mode={mode} who={identity ?? undefined} size={frameSize} badge={!showPlus}>
          {identity ? undefined : <Bot className="h-[85%] w-[85%]" style={{ color: AUTOMATION_MODE_COLOR[toAutomationMode(mode)] }} strokeWidth={1.8} aria-hidden />}
        </AutomationAvatar>
        : <Bot className={cn('h-[23px] w-[23px]', iconClassName)} strokeWidth={1.8} aria-hidden />}
      {showPlus && mode !== 'off' && <Bot aria-hidden="true" data-rita-mode-dot={mode} className={cn('absolute -right-2 -top-2 h-3.5 w-3.5', mode === 'autopilot' ? 'text-[#00e640]' : 'text-[#f97316]')} strokeWidth={2.6} />}
    </span>
  );
}
