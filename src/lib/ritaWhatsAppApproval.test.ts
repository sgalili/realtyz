import { expect, it, vi } from 'vitest';
import { exactRitaWhatsAppApproval } from '../../supabase/functions/_shared/ritaWhatsAppApproval';
import { executeConversationAction } from '../../supabase/functions/rita-conversation/actions';

it('a reminder request and a model confirmation flag cannot approve a WhatsApp send', () => {
  expect(exactRitaWhatsAppApproval(undefined, 'client', 'תזכורת להתקשר בשעה 17:30')).toBe(false);
});
it('approval requires the exact client and full content', () => {
  expect(exactRitaWhatsAppApproval({ target: 'client', content: 'שלום' }, 'other-client', 'שלום')).toBe(false);
  expect(exactRitaWhatsAppApproval({ target: 'client', content: 'שלום' }, 'client', 'שלום נוסף')).toBe(false);
  expect(exactRitaWhatsAppApproval({ target: 'client', content: 'שלום' }, 'client', 'שלום')).toBe(true);
});
it('the server never invokes WhatsApp for an unapproved Rita action', async () => {
  const invoke = vi.fn();
  const admin = { rpc: async () => ({ data: false }), functions: { invoke } };
  const client = { from: () => {
    const query = { select: () => query, eq: () => query, order: () => query,
      limit: async () => ({ data: [{ created_at: new Date().toISOString() }] }),
      maybeSingle: async () => ({ data: { id: 'client', workspace_owner_id: 'workspace', preferences: {} } }) };
    return query;
  } };
  await expect(executeConversationAction(admin, client, { kind: 'lead', target: 'client', actor: 'user', workspace: 'workspace', interaction: 'interaction' }, 'send_message', { content: 'תעברי על ההתכתבות ותזכירי לי להתקשר' })).rejects.toThrow('אישור מפורש');
  expect(invoke).not.toHaveBeenCalled();
});