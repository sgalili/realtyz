import { expect, it } from 'vitest';
import { summarizeWorkspaceTasks } from './workspaceTaskSummary';

it('counts imported and ordinary tasks once, including closed source statuses', () => {
  const now = new Date('2026-12-07T12:00:00+02:00');
  const result = summarizeWorkspaceTasks(
    [{ status: 'pending', scheduled_for: '2026-12-07T15:00:00+02:00', item_type: 'task' }],
    [
      { id: '1', action_type: 'crm_import_task', platform: 'task', content: 'איחור', created_at: '2026-12-01T10:00:00+00:00', metadata: { data: { 'סטטוס': 'פתוח', 'תאריך יעד': '2026-12-01' } } },
      { id: '2', action_type: 'crm_import_task', platform: 'task', content: 'בוצע', created_at: '2026-12-01T10:00:00+00:00', metadata: { data: { 'סטטוס': 'בוצע', 'תאריך יעד': '2026-12-01' } } },
    ],
    now,
  );
  expect(result).toMatchObject({ total: 3, open: 2, today: 1, upcoming: 1, overdue: 1, completed: 1, missingDate: 0 });
});

it('does not count scheduled posts as tasks', () => {
  const result = summarizeWorkspaceTasks([{ status: 'pending', scheduled_for: null, item_type: 'social_post' }], []);
  expect(result.total).toBe(0);
});
