import { describe, expect, it } from 'vitest';
import { replayTurns } from './RitaReplayDialog';

describe('replayTurns', () => {
  it('pairs each user message with Rita answers that followed it', () => {
    const t = replayTurns([
      { at: '2026-12-10T08:00:00Z', role: 'assistant', content: 'שלום', channel: 'whatsapp' },
      { at: '2026-12-10T08:01:00Z', role: 'user', content: 'תסרקי את הקבוצה', channel: 'whatsapp' },
      { at: '2026-12-10T08:02:00Z', role: 'assistant', content: 'א', channel: 'whatsapp' },
      { at: '2026-12-10T08:02:10Z', role: 'assistant', content: 'ב', channel: 'whatsapp' },
      { at: '2026-12-10T08:03:00Z', role: 'user', content: '  ', channel: 'whatsapp' },
    ]);
    expect(t).toHaveLength(1);
    expect(t[0].old).toBe('א\n\nב');
  });
});
