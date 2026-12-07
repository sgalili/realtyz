import { importedTaskDueAt, importedTaskStatus, isClosedTaskStatus, taskFilterMatches, type CrmImportRow, type TaskFilter } from './crmImport';

export type WorkspaceTaskSummary = Record<TaskFilter, number> & { total: number; missingDate: number };

export function summarizeWorkspaceTasks(
  scheduled: Array<{ status: string | null; scheduled_for: string | null; item_type: string | null }>,
  imported: CrmImportRow[],
  now = new Date(),
): WorkspaceTaskSummary {
  const postTypes = new Set(['social_post', 'sms_campaign', 'whatsapp_blast', 'push']);
  const tasks = scheduled.filter(item => !postTypes.has(String(item.item_type ?? '').toLowerCase())).map(item => ({
    status: String(item.status ?? 'pending'), dueAt: item.scheduled_for,
  }));
  tasks.push(...imported.map(item => ({ status: importedTaskStatus(item), dueAt: importedTaskDueAt(item) })));
  const filters: TaskFilter[] = ['open', 'today', 'upcoming', 'overdue', 'completed', 'missing_date'];
  const summary = { total: tasks.length, missingDate: tasks.filter(task => !isClosedTaskStatus(task.status) && !task.dueAt).length } as WorkspaceTaskSummary;
  for (const filter of filters) summary[filter] = tasks.filter(task => taskFilterMatches(task, filter, now)).length;
  return summary;
}
