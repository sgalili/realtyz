import { describe, expect, it } from 'vitest';
import { normalizeWhatsAppHistory, transcriptForAnalysis, whatsappAnalysisSchema, whatsappChatId, whatsappScanWindow, withTaskIds } from './clientWhatsAppScan';

describe('client WhatsApp scan', () => {
  it('uses exactly the selected day count and all available history', () => {
    const now = new Date('2026-12-09T20:00:00.000Z');
    expect(whatsappScanWindow('1', now).start?.toISOString()).toBe('2026-12-08T20:00:00.000Z');
    expect(whatsappScanWindow('2', now).start?.toISOString()).toBe('2026-12-07T20:00:00.000Z');
    expect(whatsappScanWindow('3', now).start?.toISOString()).toBe('2026-12-06T20:00:00.000Z');
    expect(whatsappScanWindow('4', now).start?.toISOString()).toBe('2026-12-05T20:00:00.000Z');
    expect(whatsappScanWindow('7', now).start?.toISOString()).toBe('2026-12-02T20:00:00.000Z');
    expect(whatsappScanWindow('all', now).start).toBeNull();
    // Since the previous scan: starts where it ended, or a week back when there was none.
    expect(whatsappScanWindow('since_last', now, new Date('2026-12-08T10:00:00.000Z')).start?.toISOString()).toBe('2026-12-08T10:00:00.000Z');
    expect(whatsappScanWindow('since_last', now, null).start?.toISOString()).toBe('2026-12-02T20:00:00.000Z');
  });

  it('imports only the exact client chat inside the selected window', () => {
    const messages = normalizeWhatsAppHistory([
      { idMessage: '1', timestamp: 1765300000, chatId: '972501234567@c.us', type: 'incoming', textMessage: 'נכון' },
      { idMessage: '2', timestamp: 1765300000, chatId: '972509999999@c.us', type: 'incoming', textMessage: 'לקוח אחר' },
      { idMessage: '3', timestamp: 1765300100, chatId: '972501234567@c.us', type: 'outgoing', textMessage: 'אקבע סיור' },
    ], '972501234567@c.us', new Date(1765300050 * 1000), new Date(1765300200 * 1000));
    expect(messages.map(message => message.id)).toEqual(['3']);
  });

  it('builds the WhatsApp chat id only from a valid Israeli number', () => {
    expect(whatsappChatId('050-1234567')).toBe('972501234567@c.us');
    expect(whatsappChatId('')).toBeNull();
    expect(whatsappChatId('123')).toBeNull();
  });

  it('keeps suggested tasks separate from saved tasks', () => {
    const analysis = whatsappAnalysisSchema.parse({ summary: 'הלקוח ביקש סיור.', tip: 'יש לתאם שעה.', tasks: [{ title: 'לתאם סיור', due_at: null, action_type: 'meeting', evidence: 'אפשר לקבוע סיור' }] });
    const tasks = withTaskIds(analysis, () => '00000000-0000-4000-8000-000000000001');
    expect(tasks[0]).toMatchObject({ status: 'suggested', scheduled_item_id: null, action_type: 'meeting' });
  });

  it('analyzes the latest messages without dropping the imported count', () => {
    const messages = Array.from({ length: 5 }, (_, index) => ({ id: String(index), chatId: '972501234567@c.us', direction: 'in' as const, sender: null, body: `הודעה ${index}`, timestamp: new Date(1765300000000 + index * 1000).toISOString(), typeMessage: 'textMessage' }));
    const selected = transcriptForAnalysis(messages, 130);
    expect(messages).toHaveLength(5);
    expect(selected.messages.length).toBeLessThan(5);
    expect(selected.messages.at(-1)?.id).toBe('4');
  });
});
