import { useCommandCenterTasks } from '@/hooks/useCommandCenter';
import { useWorkspaceFeatures } from '@/hooks/useWorkspaceFeatures';
import { useIncomingLeadsCountQuery, useScheduledDemosCountQuery } from '@/components/tasks/IncomingLeadsPanel';
import { useScheduledToursCountQuery } from '@/components/dashboard/ScheduledToursCard';
import { DEFAULT_TABS, RITA_TABS, taskTabCounts, tasksTotalForTabs } from '@/lib/commandCenterSections';

/** Live count per visible Tasks tab (open and upcoming only), for the hero dropdown and tiles. */
export function useTaskTabCountsLive(): { tabs: string[]; counts: Record<string, number> } | undefined {
  const { isRitaWorkspace } = useWorkspaceFeatures();
  const tabs = isRitaWorkspace ? RITA_TABS : DEFAULT_TABS;
  const tasks = useCommandCenterTasks();
  const leads = useIncomingLeadsCountQuery();
  const demos = useScheduledDemosCountQuery();
  const tours = useScheduledToursCountQuery();
  const required = [
    tasks,
    ...(tabs.includes('leads') ? [leads] : []),
    ...(tabs.includes('demos') ? [demos] : []),
    ...(tabs.includes('tours') ? [tours] : []),
  ];
  if (required.some(query => query.isLoading || query.isError)) return undefined;
  const counts = taskTabCounts(tasks.data ?? [], {
    leads: leads.data ?? 0,
    demos: demos.data ?? 0,
    tours: tours.data ?? 0,
  });
  return { tabs, counts };
}

/** Live sum of every visible Tasks tab, shared by the sidebar and the blue hero. */
export function useTasksTotal(): number | undefined {
  const live = useTaskTabCountsLive();
  return live ? tasksTotalForTabs(live.counts as Parameters<typeof tasksTotalForTabs>[0], live.tabs as Parameters<typeof tasksTotalForTabs>[1]) : undefined;
}
