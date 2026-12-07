import { CRM_IMPORT_ACTIVITY, type CrmImportRow } from '@/lib/crmImport';

export interface ConversationMessageLike {
  created_at?: string | null;
}

const timeOf = (value: string | null | undefined) => {
  const time = value ? new Date(value).getTime() : 0;
  return Number.isFinite(time) ? time : 0;
};

/** Imported tasks are CRM follow-ups, not evidence of an existing conversation. */
export function actualConversationActivities(
  messages: ConversationMessageLike[],
  importedRows: CrmImportRow[],
): ConversationMessageLike[] {
  return [
    ...messages,
    ...importedRows.filter(row => row.action_type === CRM_IMPORT_ACTIVITY),
  ];
}

export function hasActualConversation(
  messages: ConversationMessageLike[],
  importedRows: CrmImportRow[],
): boolean {
  return actualConversationActivities(messages, importedRows).length > 0;
}

export function latestConversationActivityAt(
  messages: ConversationMessageLike[],
  importedRows: CrmImportRow[],
): string | null {
  const latest = actualConversationActivities(messages, importedRows)
    .reduce((latestValue, row) => timeOf(row.created_at) > timeOf(latestValue) ? row.created_at ?? latestValue : latestValue, null as string | null);
  return latest;
}

export function compareConversationActivity(
  a: { count: number; latestAt: string | null; name?: string | null },
  b: { count: number; latestAt: string | null; name?: string | null },
): number {
  return b.count - a.count
    || timeOf(b.latestAt) - timeOf(a.latestAt)
    || String(a.name ?? '').localeCompare(String(b.name ?? ''), 'he');
}
