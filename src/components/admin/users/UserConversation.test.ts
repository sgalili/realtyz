import { describe, expect, it } from 'vitest';
import { mergeConversation, noteToRow, shownText, type ConvRow } from './UserConversation';

const row = (over: Partial<ConvRow>): ConvRow => ({ id: 'x', at: '2026-12-20T10:00:00Z', source: 'official', direction: 'out', sender: 'rita', mode: 'auto', content: 'שלום', media: null, meta: null, delivery: null, ...over });

describe('one conversation per user', () => {
  it('sorts oldest first and keeps one copy of a message saved twice, preferring the one with a file', () => {
    const out = mergeConversation([
      row({ id: 'm:2', at: '2026-12-20T10:01:00Z', content: 'צילום מסך', meta: { raw: { type: 'image', image: { id: '55' } } } }),
      row({ id: 'r:1', at: '2026-12-20T10:00:30Z', content: 'צילום מסך' }),
      row({ id: 'r:0', at: '2026-12-20T09:00:00Z', direction: 'in', sender: 'user', mode: null, content: 'היי' }),
    ]);
    expect(out.map(r => r.id)).toEqual(['r:0', 'm:2']);
    expect(out[1]!.mode).toBe('auto');
  });

  it('never shows the stray green circle at the start of an old reply', () => {
    expect(shownText('🟢 היי יורם')).toBe('היי יורם');
    expect(shownText('היי\n🟢 חיבור')).toBe('היי\n🟢 חיבור');
  });

  it('turns a reminder I sent into a message with its line, sender and semi automatic mode', () => {
    expect(noteToRow({ content: 'הוואטסאפ הרשמי של TORAFF, בשם ריטה:\nהיי יורם', created_at: '2026-12-20T10:00:00Z' }, 0)).toMatchObject({ source: 'official', sender: 'rita', mode: 'semi', content: 'היי יורם' });
    expect(noteToRow({ content: 'הוואטסאפ שלי:\nהיי', created_at: '2026-12-20T10:00:00Z' }, 1)).toMatchObject({ source: 'personal', sender: 'admin' });
    expect(noteToRow({ content: 'הערה רגילה', created_at: '2026-12-20T10:00:00Z' }, 2)).toBeNull();
  });
});
