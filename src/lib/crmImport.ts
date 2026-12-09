export const CRM_IMPORT_TASK = 'crm_import_task';
export const CRM_IMPORT_ACTIVITY = 'crm_import_activity';

export type CrmImportRow = {
  id: string;
  action_type: string;
  platform: string | null;
  content: string | null;
  created_at: string;
  metadata: unknown;
};

export type CrmImportData = Record<string, unknown>;

export function crmImportMetadata(row: Pick<CrmImportRow, 'metadata'>): Record<string, unknown> {
  return row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
    ? row.metadata as Record<string, unknown>
    : {};
}

export function crmImportData(row: Pick<CrmImportRow, 'metadata'>): CrmImportData {
  const data = crmImportMetadata(row).data;
  return data && typeof data === 'object' && !Array.isArray(data) ? data as CrmImportData : {};
}

export function crmText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export function crmLeadId(row: Pick<CrmImportRow, 'metadata'>): string | null {
  return crmText(crmImportMetadata(row).lead_id);
}

export function importedTaskStatus(row: Pick<CrmImportRow, 'metadata'>): string {
  return crmText(crmImportData(row)['סטטוס']) ?? 'פתוח';
}

const CLOSED_STATUSES = new Set([
  'completed', 'done', 'cancelled', 'canceled', 'sent', 'archived', 'closed',
  'בוצע', 'הושלם', 'הושלמה', 'נסגר', 'סגור', 'בוטל', 'בוטלה', 'מבוטל', 'מבוטלת',
]);

export function isClosedTaskStatus(status: string | null | undefined): boolean {
  const normalized = String(status ?? '').trim().toLowerCase();
  return CLOSED_STATUSES.has(normalized) || normalized.startsWith('סגור') || normalized.startsWith('בוטל');
}

export function importedTaskDueAt(row: Pick<CrmImportRow, 'metadata' | 'created_at'>): string | null {
  const metadata = crmImportMetadata(row);
  const explicit = crmText(metadata.due_at);
  if (explicit) return explicit;
  const date = crmText(crmImportData(row)['תאריך יעד']);
  if (!date) return null;
  const time = crmText(crmImportData(row)['שעת יעד']);
  if (time && /^\d{1,2}:\d{2}/.test(time)) return `${date}T${time.slice(0, 5)}:00`;
  return row.created_at || `${date}T10:00:00`;
}

export function importedTaskPriority(row: Pick<CrmImportRow, 'metadata'>): 'high' | 'medium' | 'low' {
  const value = crmText(crmImportData(row)['עדיפות']) ?? 'רגילה';
  if (value === 'דחוף' || value === 'גבוהה' || value === 'high' || value === 'urgent') return 'high';
  if (value === 'נמוכה' || value === 'low') return 'low';
  return 'medium';
}

export function importedTaskTitle(row: Pick<CrmImportRow, 'metadata' | 'content'>): string {
  const data = crmImportData(row);
  return crmText(data['תיאור']) ?? crmText(data['כותרת']) ?? crmText(row.content)?.split('\n')[0] ?? 'משימה';
}

export function importedTaskAction(row: Pick<CrmImportRow, 'metadata'>): string | null {
  return crmText(crmImportData(row)['סוג פעולה']);
}

export function importedTaskProperty(row: Pick<CrmImportRow, 'metadata'>): string | null {
  return crmText(crmImportData(row)['נכס קשור']);
}

export function importedActivityNextAction(row: Pick<CrmImportRow, 'metadata' | 'content'>): string | null {
  const explicit = crmText(crmImportData(row)['פעולה הבאה']);
  if (explicit) return explicit;
  const match = String(row.content ?? '').match(/פעולה הבאה:\s*([^\n]+)/);
  return match?.[1]?.trim() || null;
}

export type TaskFilter = 'open' | 'today' | 'upcoming' | 'overdue' | 'completed' | 'missing_date';

export function taskFilterMatches(
  task: { status: string; dueAt: string | null },
  filter: TaskFilter,
  now = new Date(),
): boolean {
  const closed = isClosedTaskStatus(task.status);
  if (filter === 'completed') return closed;
  if (closed) return false;
  if (filter === 'open') return true;
  if (filter === 'missing_date') return !task.dueAt;
  if (!task.dueAt) return false;
  const due = new Date(task.dueAt);
  if (Number.isNaN(due.getTime())) return false;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tomorrow = new Date(start);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (filter === 'today') return due >= start && due < tomorrow;
  if (filter === 'overdue') return due < now;
  const weekEnd = new Date(start);
  weekEnd.setDate(weekEnd.getDate() + 7);
  return due >= start && due < weekEnd;
}

export const CRM_PLATFORM_LABEL: Record<string, string> = {
  whatsapp: 'וואטסאפ',
  messenger: 'מסנג׳ר',
  facebook: 'תגובת פייסבוק',
  phone: 'שיחת טלפון',
  meeting: 'פגישה',
  crm: 'CRM',
  task: 'משימה',
};

export type ConversationFlag = {
  label: string;
  tone: 'warning' | 'info' | 'handoff' | 'closed';
};

export function conversationFlagNeedsAction(flag: ConversationFlag | null): flag is ConversationFlag {
  return !!flag && flag.tone !== 'closed';
}

/** Uses only explicit imported wording; it never infers consent or delivery. */
export function conversationFlag(
  lead: { status?: string | null; lead_stage?: string | null; preferences?: unknown } | null | undefined,
  activities: CrmImportRow[],
  tasks: CrmImportRow[],
): ConversationFlag | null {
  const prefs = lead?.preferences && typeof lead.preferences === 'object' ? lead.preferences as Record<string, unknown> : {};
  const imported = prefs.crm_import && typeof prefs.crm_import === 'object' ? prefs.crm_import as Record<string, unknown> : {};
  const data = imported.data && typeof imported.data === 'object' ? imported.data as Record<string, unknown> : {};
  const leadStatus = [lead?.status, lead?.lead_stage, crmText(data['סטטוס'])].filter(Boolean).join(' ');
  if (/מוקפא|הוקפא/.test(leadStatus)) return { label: 'מוקפא', tone: 'closed' };
  if (/סגור|נסגר|closed|ללא המשך טיפול/.test(leadStatus)) return { label: 'סגור', tone: 'closed' };

  const latestActivity = [...activities].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const text = `${latestActivity?.content ?? ''}\n${importedActivityNextAction(latestActivity ?? { metadata: {}, content: '' } as CrmImportRow) ?? ''}`;
  if (/הועבר(?:ה)? ל(?:טיפול|גורם)|גורם נוסף|בטיפולו של|הפנה\s+[^\n]*לבן/.test(text)) return { label: 'הועבר לטיפול נוסף', tone: 'handoff' };
  const openTask = tasks.some(task => !isClosedTaskStatus(importedTaskStatus(task)));
  if (/נשלחו?\s+(פרטים|תמונות)|שלח\s+(פרטים|תמונות)|(תמונות|פרטים)[^\n]{0,50}נשלחו/.test(text)) {
    return { label: 'נשלחו פרטים · למעקב', tone: 'info' };
  }
  if (/ממתין לתשובה|לא נראית תשובה|טרם התקבלה תשובה|לא הגיב|לא ענה|מענה בפרטי/.test(text)) {
    return { label: 'ממתין למענה', tone: 'warning' };
  }
  if (openTask || importedActivityNextAction(latestActivity ?? { metadata: {}, content: '' } as CrmImportRow)) {
    return { label: 'ממתין למעקב', tone: 'info' };
  }
  return null;
}
