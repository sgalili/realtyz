import { describe, expect, it } from 'vitest';
import { dedupeMessages, withinDays, type WaIncoming } from './waGroupMonitorPolicy';

const msg = (id: string, at: string | null): WaIncoming => ({ messageId: id, groupId: '1@g.us', groupName: null, senderChatId: null, senderName: null, content: 'x', messageAt: at });
describe('group scan window', () => {
  it('keeps only the chosen days and removes duplicates', () => {
    const now = Date.parse('2026-12-14T12:00:00Z');
    const list = dedupeMessages([msg('a', '2026-12-13T12:00:00Z'), msg('a', '2026-12-13T12:00:00Z'), msg('b', '2026-12-05T12:00:00Z'), msg('c', null)]);
    expect(list.map(m => m.messageId)).toEqual(['a', 'b', 'c']);
    expect(withinDays(list, 3, now).map(m => m.messageId)).toEqual(['a', 'c']);
    expect(withinDays(list, 7, now).map(m => m.messageId)).toEqual(['a', 'c']);
  });
});
