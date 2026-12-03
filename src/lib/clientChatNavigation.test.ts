import { describe, expect, it } from 'vitest';
import { buildClientChatNavigation, readClientChatNavigation } from './clientChatNavigation';

describe('client card to chat return context', () => {
  it('returns to the exact originating card only for the same active lead', () => {
    const state = buildClientChatNavigation({ leadId: 'lead-1', name: 'דנה לוי', returnTo: '/lead-crm/lead-1', returnScroll: 240 });
    expect(readClientChatNavigation(state, 'lead-1')).toMatchObject({ name: 'דנה לוי', returnTo: '/lead-crm/lead-1', returnScroll: 240 });
    expect(readClientChatNavigation(state, 'lead-2')).toBeNull();
    expect(readClientChatNavigation(state, null)).toBeNull();
  });

  it('preserves an embedded card return without accepting an external destination', () => {
    const embedded = buildClientChatNavigation({ leadId: 'lead-1', name: 'דנה לוי', returnTo: '/inbox?lead=lead-1', profileReturnLeadId: 'lead-1' });
    expect(readClientChatNavigation(embedded, 'lead-1')?.profileReturnLeadId).toBe('lead-1');
    expect(readClientChatNavigation({ clientChat: { leadId: 'lead-1', returnTo: 'https://example.com' } }, 'lead-1')).toBeNull();
  });
});
