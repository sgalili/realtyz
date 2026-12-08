import { describe, expect, it } from 'vitest';
import { waMonitorConversationEnded } from './waMonitorConversationPolicy';
describe('WhatsApp automatic consent ends with the conversation', () => {
  it.each(['להתראות', 'תודה, להתראות', 'סיימנו', 'סיימי את השיחה', 'אל תשלחי יותר', 'לא מעוניינת'])('ends the consent on %s', text => {
    expect(waMonitorConversationEnded(text.replace(',', ''))).toBe(true);
  });
  it('keeps an ongoing property question open instead of ending on an embedded farewell', () => {
    expect(waMonitorConversationEnded('אפשר לראות את הדירה מחר?')).toBe(false);
    expect(waMonitorConversationEnded('לפני שאומר להתראות, מה המחיר?')).toBe(false);
  });
});
