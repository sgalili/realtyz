import { Bot, Plus } from 'lucide-react';
import { IdentityAvatar } from '@/components/campaigns/IdentityAvatar';
import { usePlatformSettings } from '@/hooks/usePlatformSettings';
import { ritaIdentitySaved } from '@/lib/ritaIdentity';
import type { RitaMode } from '@/lib/ritaMode';
import { cn } from '@/lib/utils';

/**
 * The Rita automation button face everywhere: a robot by default, Rita's photo for "בשם ריטה",
 * the personal WhatsApp photo for "בשמי". The small plus shows only with showPlus (the client card toolbar).
 */
export function RitaAutomationIcon({ mode, scopes = [], className, iconClassName, plusClassName = 'bg-background text-current', showPlus = false }: { showPlus?: boolean; mode: RitaMode; scopes?: string[]; className?: string; iconClassName?: string; plusClassName?: string }) {
  const { settings } = usePlatformSettings();
  const identity = mode === 'off' ? null : ritaIdentitySaved(settings.extra, scopes);
  return (
    <span className={cn('relative inline-flex shrink-0', className)} data-rita-identity={identity ?? 'none'}>
      {identity
        ? <IdentityAvatar who={identity} className={cn('h-[23px] w-[23px] shrink-0 rounded-full object-cover', iconClassName)} />
        : <Bot className={cn('h-[23px] w-[23px]', iconClassName)} strokeWidth={1.8} aria-hidden />}
      {showPlus && <Plus aria-hidden="true" className={cn('tool-plus absolute -right-1.5 -top-1.5 h-3.5 w-3.5 rounded-full', plusClassName)} strokeWidth={3} />}
    </span>
  );
}
