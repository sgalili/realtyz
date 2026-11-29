import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { INITIAL_BROKER_IMPORT_CAP, startTargetBrokerImport } from '@/lib/brokerTargetImport';
import { inviteLockReason } from '@/lib/brokerInviteGate';
import type { ContactBroker } from './BrokerContactQueueCard';

/** Per-broker import status: "הוספה" imports up to five more cards, and invitations stay locked until properties arrive. */
export function BrokerImportGate({ b, override, onOverride }: { b: ContactBroker; override: boolean; onOverride: () => void }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [needsUrl, setNeedsUrl] = useState(false);
  const [url, setUrl] = useState('');
  const [message, setMessage] = useState('');
  const lock = inviteLockReason(b, override);
  const run = async () => {
    setBusy(true);
    const result = await startTargetBrokerImport(b.user_id, (b.drafts ?? 0) + INITIAL_BROKER_IMPORT_CAP, needsUrl ? url : undefined);
    setBusy(false); setMessage(result.message);
    if (result.kind === 'needs_url') setNeedsUrl(true);
    if (result.kind === 'started') { setNeedsUrl(false); toast.success(result.message); void qc.invalidateQueries({ queryKey: ['broker-contact-queue'] }); void qc.invalidateQueries({ queryKey: ['admin-broker-import-jobs'] }); }
  };
  return <div className="space-y-1 text-sm sm:text-base">
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" size="sm" variant="outline" className="h-8 gap-1" disabled={busy || b.importing || (needsUrl && !url.trim())} onClick={() => void run()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}הוספה</Button>
      {lock && <span className="min-w-0 text-muted-foreground">{lock}</span>}
      {lock && !b.importing && <Button type="button" size="sm" variant="ghost" className="h-8 text-primary" onClick={onOverride}>שליחה ללא נכסים</Button>}
    </div>
    {needsUrl && <Input dir="ltr" aria-label="קישור לעמוד המשרד ביד2" placeholder="https://www.yad2.co.il/realestate/agency/..." className="h-8 text-left" value={url} onChange={event => setUrl(event.target.value)} />}
    {message && <p role="status" className="text-muted-foreground">{message}</p>}
  </div>;
}
