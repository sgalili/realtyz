import { describe, expect, it } from 'vitest';
import { personalEnqueueErrorText } from './personalWhatsAppCampaign.server';
import { findRecentPersonalOutgoing } from './personalWhatsAppProvider.server';
import { personalWaCampaignInput } from './personalWhatsAppCampaignPolicy';

const base = { workspace: '11111111-1111-4111-8111-111111111111', batch: '22222222-2222-4222-8222-222222222222', kind: 'group' as const, targets: [{ id: '120363-1@g.us', name: 'קבוצה' }], acknowledged: true as const };
const conn = { instance: '123', token: 't', phone: '972500000000' };

describe('personal WhatsApp campaign fixes', () => {
  it('allows a recording without text but not an empty message without a file', () => {
    expect(personalWaCampaignInput.safeParse({ ...base, message: '', media: { path: `${base.workspace}/33333333-3333-4333-8333-333333333333.webm`, name: 'r.webm', mime: 'audio/webm', size: 10 } }).success).toBe(true);
    expect(personalWaCampaignInput.safeParse({ ...base, message: '' }).success).toBe(false);
  });
  it('accepts one AI wording per repeat and rejects a mismatched count', () => {
    const repeat = { engine: 'group' as const, everyHours: 24, batches: ['44444444-4444-4444-8444-444444444444', '55555555-5555-4555-8555-555555555555'] };
    expect(personalWaCampaignInput.safeParse({ ...base, message: 'דירה', repeat: { ...repeat, variations: ['נוסח א', 'נוסח ב'] } }).success).toBe(true);
    expect(personalWaCampaignInput.safeParse({ ...base, message: 'דירה', repeat: { ...repeat, variations: ['נוסח א'] } }).success).toBe(false);
  });
  it('names the exact queue failure reason', () => {
    expect(personalEnqueueErrorText('Use your own connected personal WhatsApp')).toContain('מנותק');
    expect(personalEnqueueErrorText('Personal WhatsApp campaigns are paused')).toContain('מושהית');
    expect(personalEnqueueErrorText('Maximum 100 queued targets')).toContain('מכסה');
    expect(personalEnqueueErrorText('Invalid or duplicate targets')).toContain('קבוצה לא נמצאה');
    expect(personalEnqueueErrorText('Invalid personal WhatsApp job')).toContain('לא נשלחה אף הודעה');
  });
  it('confirms a send without an ID only when it appears in recent outgoing messages, with limited checks', async () => {
    let calls = 0;
    const found = await findRecentPersonalOutgoing(conn, '1@g.us', 'היי', (async () => { calls++; return new Response(JSON.stringify(calls < 2 ? [] : [{ chatId: '1@g.us', textMessage: 'היי', idMessage: 'ABC' }])); }) as unknown as typeof fetch, 3, 0);
    expect(found).toBe('ABC');
    calls = 0;
    const missing = await findRecentPersonalOutgoing(conn, '1@g.us', 'היי', (async () => { calls++; return new Response('[]'); }) as unknown as typeof fetch, 3, 0);
    expect(missing).toBeNull(); expect(calls).toBe(3);
  });
});
