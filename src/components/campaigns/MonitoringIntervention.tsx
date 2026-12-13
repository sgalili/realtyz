import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useAuth } from '@/hooks/useAuth';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { WaGroupKeywordMonitor } from '@/components/social/WaGroupKeywordMonitor';
import { FbKeywordMonitor } from '@/components/social/FbKeywordMonitor';
import { CampaignServiceIcon } from './CampaignServiceIcon';
import { readMonitoringActivity, controlMonitoringActivity } from '@/lib/monitoringActivity.functions';
import { readWaGroupMonitor } from '@/lib/waGroupMonitor.functions';
import { readMonitorStack } from '@/lib/fbMonitor.functions';
import { getPersonalWaAccounts } from '@/lib/personalWhatsAppAccounts.functions';
import { isPersonalWaAccountUsable } from '@/lib/personalWhatsAppAccounts';
import { formatPhoneDisplay } from '@/lib/formatPhone';
import { hasSavedMonitoring, shouldAutoResumeMonitoring } from '@/lib/monitoringPresentation';

/**
 * Monitoring has no stop or resume buttons: it runs whenever at least one
 * saved search is switched on, and a leftover user pause (including the queue
 * it held) is lifted quietly in the background without notifying the user.
 * Safety pauses are untouched: the server only clears 'user_paused'.
 */
export function MonitoringIntervention({ defaultTab = 'whatsapp' }: { defaultTab?: 'whatsapp' | 'facebook' } = {}) {
  const workspace = useActiveWorkspaceOwnerId();
  const { user } = useAuth();
  const client = useQueryClient();
  const read = useServerFn(readMonitoringActivity);
  const control = useServerFn(controlMonitoringActivity);
  const readWa = useServerFn(readWaGroupMonitor);
  const readFb = useServerFn(readMonitorStack);
  const readAccounts = useServerFn(getPersonalWaAccounts);
  const [accountId, setAccountId] = useState<string | null>(null);
  const activity = useQuery({ queryKey: ['monitoring-activity', workspace], enabled: !!workspace, refetchInterval: 10000,
    queryFn: () => { if (!workspace) throw new Error('אין סביבת עבודה'); return read({ data: { workspace } }); } });
  const paused = activity.data?.paused ?? true;
  const wa = useQuery({ queryKey: ['wa-group-monitor', workspace], enabled: !!workspace, refetchInterval: 15000, queryFn: () => { if (!workspace) throw new Error('אין סביבת עבודה'); return readWa({ data: { workspace } }); } });
  const fb = useQuery({ queryKey: ['fb-monitor-stack', workspace, 100], enabled: !!workspace, refetchInterval: 15000, queryFn: () => { if (!workspace) throw new Error('אין סביבת עבודה'); return readFb({ data: { workspace, limit: 100 } }); } });
  const accountsQuery = useQuery({ queryKey: ['personal-wa-accounts', user?.id], enabled: !!user, queryFn: () => readAccounts() });
  const accounts = accountsQuery.data ?? [];
  const resolvedAccountId = accountId ?? accounts.find(account => !account.secondary)?.id ?? null;
  const shownPhone = accounts.find(account => account.id === resolvedAccountId && !!account.phone && isPersonalWaAccountUsable(account))?.phone ?? null;
  const pageName = (fb.data?.pages ?? []).find(page => !!page.page_name?.trim())?.page_name?.trim() ?? null;
  const saved = hasSavedMonitoring(wa.data?.rules ?? [], fb.data?.rules ?? []);

  const resuming = useRef(false);
  useEffect(() => {
    if (!workspace || resuming.current || !activity.data) return;
    if (!shouldAutoResumeMonitoring(activity.data.paused, saved)) return;
    resuming.current = true;
    void control({ data: { workspace, paused: false, confirmed: true } })
      .then(next => {
        client.setQueryData(['monitoring-activity', workspace], next);
        return Promise.all(['wa-group-monitor', 'fb-monitor-stack', 'personal-wa-campaign'].map(key => client.invalidateQueries({ queryKey: [key, workspace] })));
      })
      .catch(() => { /* Silent by design: the next poll retries. */ })
      .finally(() => { resuming.current = false; });
  }, [workspace, activity.data, saved, control, client]);

  return <section dir="rtl" className="mx-auto w-full max-w-3xl pb-28 pt-[15px]">
    <Tabs defaultValue={defaultTab} dir="rtl">
      <div className="sticky top-0 z-30 bg-background">
        <TabsList className="grid h-auto min-h-14 w-full grid-cols-2">
          <TabsTrigger value="whatsapp" className="min-h-12 gap-2 py-1 text-lg"><CampaignServiceIcon channel="whatsapp" /><TabLabel title="וואטסאפ" detail={shownPhone ? formatPhoneDisplay(shownPhone) : null} ltr /></TabsTrigger>
          <TabsTrigger value="facebook" className="min-h-12 gap-2 py-1 text-lg"><CampaignServiceIcon channel="facebook" /><TabLabel title="פייסבוק" detail={pageName} /></TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="whatsapp" className="pt-8"><WaGroupKeywordMonitor key={workspace} paused={paused} accountId={resolvedAccountId} onAccountChange={setAccountId} /></TabsContent>
      <TabsContent value="facebook" className="pt-8"><FbKeywordMonitor key={workspace} paused={paused} /></TabsContent>
    </Tabs>
  </section>;
}

function TabLabel({ title, detail, ltr = false }: { title: string; detail: string | null; ltr?: boolean }) {
  return <span className="flex min-w-0 flex-col items-start leading-tight">
    <span>{title}</span>
    {detail && <span dir={ltr ? 'ltr' : undefined} className="max-w-full truncate text-xs font-normal text-muted-foreground">{detail}</span>}
  </span>;
}
