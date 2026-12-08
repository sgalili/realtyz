import { describe, expect, it } from 'vitest';
import type { CommandTask } from '@/hooks/useCommandCenter';
import { DEFAULT_TABS, RITA_TABS, taskTabCounts, tasksTotalForTabs } from './commandCenterSections';

const task = (source: CommandTask['source'], actionType: string | null = null): CommandTask => ({
  id: `${source}-${actionType}`,
  source,
  title: 'משימה',
  description: null,
  priority: 'medium',
  status: 'open',
  dueAt: null,
  leadId: null,
  leadName: null,
  leadPhone: null,
  listingId: null,
  listingLabel: null,
  listingMeta: null,
  listingDealType: null,
  listingThumb: null,
  actionType,
  leadAvatar: null,
  relatedProperty: null,
});

describe('tasks total across visible tabs', () => {
  const tasks = [
    task('task'),
    task('imported_task'),
    task('imported_activity'),
    task('note', 'interaction'),
    task('note', 'note'),
    task('meeting', 'call'),
  ];
  const counts = taskTabCounts(tasks, { tours: 3, leads: 4, demos: 5 });

  it('sums tours, tasks, calls, incoming leads and notes in a standard workspace', () => {
    expect(tasksTotalForTabs(counts, DEFAULT_TABS)).toBe(3 + 6 + 4);
  });

  it('sums tasks, demos and calls only in Rita workspace', () => {
    expect(tasksTotalForTabs(counts, RITA_TABS)).toBe(2 + 5 + 3);
  });

  it('returns zero when every visible tab is empty', () => {
    expect(tasksTotalForTabs(taskTabCounts([], { tours: 0, leads: 0, demos: 0 }), DEFAULT_TABS)).toBe(0);
  });
});
