import { Button } from '@/components/ui/button';
import { inviteLockReason } from '@/lib/brokerInviteGate';
import type { ContactBroker } from './BrokerContactQueueCard';

/** Invitation readiness only; importing stays in the dedicated import controls. */
export function BrokerImportGate({ b, override, onOverride }: { b: ContactBroker; override: boolean; onOverride: () => void }) {
  const lock = inviteLockReason(b, override);
  if (!lock) return null;
  return <div className="space-y-1 text-sm sm:text-base">
    <div className="flex flex-wrap items-center gap-2">
      {lock && <span className="min-w-0 text-muted-foreground">{lock}</span>}
      {lock && !b.importing && <Button type="button" size="sm" variant="ghost" className="h-8 text-primary" onClick={onOverride}>שליחה ללא נכסים</Button>}
    </div>
  </div>;
}
