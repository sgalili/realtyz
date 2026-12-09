import { describe, expect, it } from 'vitest';
import { timelineDate, timelineEvents, timelineMessageTarget, timelineInboxUrl, recentTimelineEvents, shouldRotateTimeline, timelineHebrew, timelineStatusInLabel, uniqueTimelineText, timelineTextOutsideLabel, type TimelineEvent } from './smartTimeline';
const event = (id: string, patch: Partial<TimelineEvent> = {}): TimelineEvent => ({ id, kind: 'message', label: id, detail: '', at: '2025-01-01T10:00:00Z', channel: 'whatsapp', ...patch });
describe('smart timeline', () => {
  it('puts open imported and scheduled statuses before reverse chronological history without mutating input', () => {
    const input = [event('new', { at: '2026-01-01' }), event('closed', { kind: 'task', taskStatus: 'הושלם', at: '2025-06-01' }), event('import', { kind: 'task', taskStatus: 'פתוח' }), event('scheduled', { kind: 'task', taskStatus: 'pending', at: '2025-02-01' })];
    expect(timelineEvents(input).map(e => e.id)).toEqual(['scheduled', 'import', 'new', 'closed']);
    expect(input[0].id).toBe('new');
  });
  it.each(['done', 'cancelled', 'sent', 'archived', 'סגור', 'בוטלה'])('does not prioritize closed task status %s', taskStatus => {
    expect(timelineEvents([event('task', { kind: 'task', taskStatus }), event('new', { at: '2026-01-01' })]).map(e => e.id)).toEqual(['new', 'task']);
  });
  it('combines channel and activity filters', () => {
    const input = [event('wa'), event('mail', { channel: 'email' }), event('task', { channel: 'email', kind: 'task' })];
    expect(timelineEvents(input, { channel: 'email', kind: 'task' }).map(e => e.id)).toEqual(['task']);
    expect(timelineEvents(input, { kind: 'message' })).toHaveLength(2);
    expect(timelineEvents(input, { channel: 'phone' })).toEqual([]);
  });
  it('supports multiple simultaneous channel and activity icon filters', () => {
    const input = [event('wa'), event('mail', { channel: 'email' }), event('task', { channel: 'email', kind: 'task' }), event('call', { channel: 'phone', kind: 'call' })];
    expect(timelineEvents(input, { channels:['whatsapp','email'] }).map(e => e.id)).toEqual(['task','mail','wa']);
    expect(timelineEvents(input, { channels:['whatsapp','email'],kinds:['message'] }).map(e => e.id)).toEqual(['mail','wa']);
    expect(timelineEvents(input, { kinds:['message','call'] })).toHaveLength(3);
  });
  it('translates system labels and removes repeated text within an item', () => {
    expect(timelineHebrew('inbound_call')).toBe('שיחה נכנסת');
    expect(timelineHebrew('task')).toBe('משימה');
    expect(timelineHebrew('pending')).toBe('ממתין');
    expect(timelineHebrew('tour scheduled')).toBe('נקבע סיור');
    expect(timelineHebrew('tour_scheduled')).toBe('נקבע סיור');
    expect(timelineStatusInLabel('משימה · ממתין', 'pending')).toBe(true);
    expect(timelineStatusInLabel('משימה', 'pending')).toBe(false);
    expect(timelineHebrew('sms')).toBe('מסרון');
    expect(uniqueTimelineText('משימה · מעקב','משימה','מעקב','לחזור מחר')).toBe('משימה · מעקב · לחזור מחר');
    expect(timelineTextOutsideLabel('לברר עם הלקוח','לברר עם הלקוח · לחזור מחר')).toBe('לחזור מחר');
    expect(timelineTextOutsideLabel('לברר עם הלקוח','לברר עם הלקוח\nסטטוס: בוטל')).toBe('סטטוס: בוטל');
  });
  it.each([undefined, null, '', ' ', 'invalid', '2025-99-99'])('rejects missing or invalid dates %s without using now', at => {
    expect(timelineDate(at)).toBeNull();
    expect(timelineEvents([event('bad', { at: at as string | null })])).toEqual([]);
  });
  it('normalizes valid dates and orders actual recent activity independently of task priority', () => {
    expect(timelineDate('2025-01-01T12:00:00+02:00')).toBe('2025-01-01T10:00:00.000Z');
    expect(recentTimelineEvents([event('oldTask', { kind: 'task' }), event('new', { at: '2026-01-01' })])[0].id).toBe('new');
    expect(recentTimelineEvents(Array.from({ length: 8 }, (_, i) => event(String(i))))).toHaveLength(5);
  });
  it('uses native IDs and the exact existing imported DOM target prefix', () => {
    expect(timelineMessageTarget('native')).toBe('native');
    expect(timelineMessageTarget('old-id', true)).toBe('crm-activity-old-id');
    const url = new URL(timelineInboxUrl('lead 1', event('x', { channel: 'facebook', messageTarget: timelineMessageTarget('old-id', true) }))!, 'https://test.local');
    expect(Object.fromEntries(url.searchParams)).toEqual({ lead: 'lead 1', channel: 'facebook', message: 'crm-activity-old-id' });
    expect(timelineInboxUrl('lead', event('note'))).toBeNull();
  });
  it('rotates only multiple collapsed, unpaused entries with no reduced motion', () => {
    expect(shouldRotateTimeline(2, false, false, false)).toBe(true);
    expect(shouldRotateTimeline(1, false, false, false)).toBe(false);
    expect(shouldRotateTimeline(2, true, false, false)).toBe(false);
    expect(shouldRotateTimeline(2, false, true, false)).toBe(false);
    expect(shouldRotateTimeline(2, false, false, true)).toBe(false);
  });
});
