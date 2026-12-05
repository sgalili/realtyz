import { useEffect, useRef, useState } from 'react';
import { RefreshCw, Settings2 } from 'lucide-react';
import { toast } from 'sonner';
import { FacebookGroupsIcon } from '@/components/icons/FacebookGroupsIcon';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { FacebookCloudConnectGate } from './FacebookCloudConnectGate';
import { GroupDiscoveryDialog } from './GroupDiscoveryDialog';
import { Button } from '@/components/ui/button';
import { getCloudSessionState, type CloudSessionState } from '@/lib/cloudSession';
import { fetchGroupsViaCloud } from '@/lib/cloudGroupDiscovery';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useGroupQueueLive } from '@/hooks/useGroupQueueLive';

export function CloudGroupConnection({ onRefresh }: { onRefresh: () => void }) {
  const owner = useActiveWorkspaceOwnerId();
  const [open, setOpen] = useState(false);
  const [discoveryOpen, setDiscoveryOpen] = useState(false);
  const [state, setState] = useState<CloudSessionState | null>(null);
  const [syncing, setSyncing] = useState(false);
  const ownerRef = useRef(owner);
  const refreshRef = useRef(onRefresh);
  const controller = useRef<AbortController | null>(null);
  refreshRef.current = onRefresh;

  const reloadState = async () => {
    const snapshot = owner;
    if (!snapshot) return;
    const next = await getCloudSessionState();
    if (ownerRef.current !== snapshot) return;
    setState(next);
    refreshRef.current();
  };

  useEffect(() => {
    ownerRef.current = owner;
    controller.current?.abort(new DOMException('Workspace changed', 'AbortError'));
    controller.current = null;
    setSyncing(false);
    setState(null);
    void reloadState();
    return () => { controller.current?.abort(new DOMException('Workspace changed', 'AbortError')); };
  }, [owner]);
  useGroupQueueLive(owner, () => { void reloadState(); });

  const refresh = async () => {
    const snapshot = owner;
    if (!snapshot || controller.current) return;
    const abort = new AbortController();
    controller.current = abort;
    setSyncing(true);
    try {
      const groups = await fetchGroupsViaCloud('', {
        syncMemberships: true,
        signal: abort.signal,
        onProgress: () => { if (ownerRef.current === snapshot) refreshRef.current(); },
      });
      if (ownerRef.current !== snapshot) return;
      await reloadState();
      toast.success(groups.length ? `סונכרנו ${groups.length} קבוצות מהחשבון ומכל דפי פייסבוק` : 'הסנכרון הושלם ולא נמצאו קבוצות משויכות');
    } catch (error) {
      if (ownerRef.current !== snapshot || abort.signal.aborted) return;
      refreshRef.current();
      toast.error(error instanceof Error ? error.message : 'סנכרון הקבוצות נכשל. הקבוצות השמורות נשארות.');
    } finally {
      if (controller.current === abort) {
        controller.current = null;
        if (ownerRef.current === snapshot) setSyncing(false);
      }
    }
  };

  return <div className="flex min-w-0 items-center gap-1.5 text-sm">
    <FacebookGroupsIcon className="h-4 w-4" />
    <span className="truncate">{!state ? 'בודק חיבור פייסבוק…' : state.active && state.workerReady ? 'חיבור פייסבוק שמור' : state.active ? 'החיבור אינו זמין' : 'נדרש חיבור פייסבוק'}</span>
    <Button variant="ghost" size="icon" title="רענון כל הקבוצות מכל דפי פייסבוק" aria-label="רענון כל הקבוצות מכל דפי פייסבוק" disabled={!owner || syncing} onClick={() => void refresh()}><RefreshCw className={syncing ? 'animate-spin motion-reduce:animate-none' : ''} /></Button>
    <Button variant="ghost" size="icon" title="חיבור לפייסבוק" aria-label="חיבור לפייסבוק" onClick={() => setOpen(true)}><Settings2 className="h-4 w-4" /></Button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent dir="rtl" className="sm:max-w-md"><DialogTitle className="sr-only">חיבור מהיר לפייסבוק</DialogTitle><DialogDescription className="sr-only">חיבור וסנכרון קבוצות בפייסבוק</DialogDescription><FacebookCloudConnectGate key={owner} alwaysVisible onSynced={() => void reloadState()} onDiscover={() => { setOpen(false); setDiscoveryOpen(true); }} /></DialogContent></Dialog>
    <GroupDiscoveryDialog key={owner} open={discoveryOpen} onOpenChange={setDiscoveryOpen} onJoined={onRefresh} />
  </div>;
}
