import { describe, expect, it } from 'vitest';
import { CRM_IMPORT_ACTIVITY, CRM_IMPORT_TASK, type CrmImportRow } from '@/lib/crmImport';
import { actualConversationActivities, compareConversationActivity, hasActualConversation, latestConversationActivityAt } from '@/lib/inboxActivity';

const row = (action_type: string, created_at: string): CrmImportRow => ({
  id: `${action_type}-${created_at}`,
  created_at,
  action_type,
  platform: 'whatsapp',
  content: 'פעילות',
  metadata: {},
});

describe('inbox actual conversation activity', () => {
  it('hides a contact with no messages and no imported activity', () => {
    expect(hasActualConversation([], [])).toBe(false);
  });

  it('does not count a future imported task as a conversation', () => {
    const task = row(CRM_IMPORT_TASK, '2026-12-15T10:00:00.000Z');
    expect(hasActualConversation([], [task])).toBe(false);
    expect(actualConversationActivities([], [task])).toEqual([]);
  });

  it('uses the real latest message or imported activity timestamp', () => {
    const activity = row(CRM_IMPORT_ACTIVITY, '2026-12-06T12:00:00.000Z');
    const task = row(CRM_IMPORT_TASK, '2026-12-15T10:00:00.000Z');
    expect(latestConversationActivityAt([{ created_at: '2026-12-07T08:00:00.000Z' }], [activity, task])).toBe('2026-12-07T08:00:00.000Z');
    expect(latestConversationActivityAt([], [activity, task])).toBe('2026-12-06T12:00:00.000Z');
  });

  it('sorts higher activity counts first, then the latest real activity', () => {
    expect(compareConversationActivity(
      { count: 2, latestAt: '2026-12-07T08:00:00.000Z', name: 'שני' },
      { count: 5, latestAt: '2026-12-01T08:00:00.000Z', name: 'חמש' },
    )).toBeGreaterThan(0);
    expect(compareConversationActivity(
      { count: 2, latestAt: '2026-12-06T08:00:00.000Z', name: 'מוקדם' },
      { count: 2, latestAt: '2026-12-07T08:00:00.000Z', name: 'מאוחר' },
    )).toBeGreaterThan(0);
  });
});
