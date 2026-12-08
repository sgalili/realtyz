import { describe, expect, it } from 'vitest';
import { assertWaActivityRunning, matchKeywords, maySendFinding, parseGroupMessages } from '@/lib/waGroupMonitorPolicy';
describe('wa group monitor policy', () => {
  it('blocks monitoring and sending while paused and allows explicit resumed activity', () => {
    expect(() => assertWaActivityRunning(true)).toThrow('הפעילות מושהית');
    expect(() => assertWaActivityRunning(false)).not.toThrow();
  });
  it('matches only when every word of a keyword appears, including Hebrew prefixes', () => {
    expect(matchKeywords('מחפשים דירה בהרצליה עד 3 מיליון', ['דירה הרצליה', 'תל אביב'])).toEqual(['דירה הרצליה']);
    expect(matchKeywords('דירה בנתניה', ['דירה הרצליה'])).toEqual([]);
  });
  it('keeps only group text messages', () => {
    const rows = parseGroupMessages([
      { idMessage: 'a', chatId: '1203-1@g.us', senderId: '972501234567@c.us', textMessage: 'שלום', timestamp: 1700000000 },
      { idMessage: 'b', chatId: '972501234567@c.us', textMessage: 'פרטי' },
      { idMessage: 'c', chatId: '1203-1@g.us', typeMessage: 'imageMessage' },
    ]);
    expect(rows.map(r => r.messageId)).toEqual(['a']);
    expect(rows[0]?.senderChatId).toBe('972501234567@c.us');
  });
  it('never sends without explicit approval unless autopilot consent was recorded', () => {
    expect(maySendFinding('manual', false, true)).toBe(false);
    expect(maySendFinding('copilot', false, true)).toBe(false);
    expect(maySendFinding('autopilot', false, false)).toBe(false);
    expect(maySendFinding('autopilot', false, true)).toBe(true);
    expect(maySendFinding('copilot', true, false)).toBe(true);
  });
});
