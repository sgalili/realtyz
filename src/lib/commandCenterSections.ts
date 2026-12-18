import { isClosedTaskStatus } from '@/lib/crmImport';
import type { CommandTask } from '@/hooks/useCommandCenter';

export type SectionTab = 'tours' | 'tasks' | 'leads' | 'demos' | 'notes' | 'calls';

export const DEFAULT_TABS: SectionTab[] = ['tours', 'tasks', 'calls', 'notes'];
export const RITA_TABS: SectionTab[] = ['tasks', 'demos', 'calls'];

export function sectionOf(task: CommandTask): SectionTab {
  if (task.source === 'imported_task') return 'tasks';
  if (task.source === 'imported_activity') return 'calls';
  if (task.source === 'note') return task.actionType === 'interaction' || task.actionType === 'message' ? 'calls' : 'notes';
  if (task.source === 'meeting') return task.actionType === 'call' ? 'calls' : 'tasks';
  if (task.actionType === 'call') return 'calls';
  return 'tasks';
}

export function taskTabCounts(
  tasks: CommandTask[],
  external: { tours: number; leads: number; demos: number },
): Record<SectionTab, number> {
  const counts: Record<SectionTab, number> = {
    tours: external.tours,
    tasks: 0,
    leads: external.leads,
    demos: external.demos,
    notes: 0,
    calls: 0,
  };
  // Only open items count, so a tile matches the list it opens and drops at once after a delete or a done.
  for (const task of tasks) if (!isClosedTaskStatus(task.status)) counts[sectionOf(task)] += 1;
  return counts;
}

export function tasksTotalForTabs(counts: Record<SectionTab, number>, tabs: SectionTab[]): number {
  return tabs.reduce((total, tab) => total + (counts[tab] ?? 0), 0);
}
