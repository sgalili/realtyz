import { expect, it } from 'vitest';
import { existingInvitationSend } from '../../supabase/functions/_shared/brokerInvitationSendState';

const prior = { created_by: 'admin', broker_id: 'broker', template_name: 'exact-template', status: 'accepted', message_id: 'wamid.saved' };
it('recovers a confirmed receipt for the exact caller, broker and template', () => {
  expect(existingInvitationSend(prior, 'admin', 'broker', 'exact-template')).toEqual({ success: true, status: 'accepted', message_id: 'wamid.saved', duplicate: true });
});
it.each(['sending', 'unknown', 'failed'])('keeps %s claims unresolved without permission to resend', status => {
  expect(existingInvitationSend({ ...prior, status, message_id: null }, 'admin', 'broker', 'exact-template')).toMatchObject({ success: false, status: 'unresolved', duplicate: true });
});
it('does not invent acceptance without a provider message id', () => {
  expect(existingInvitationSend({ ...prior, message_id: null }, 'admin', 'broker')).toMatchObject({ success: false, status: 'unresolved' });
});
it.each([['other-admin', 'broker', 'exact-template'], ['admin', 'other-broker', 'exact-template'], ['admin', 'broker', 'other-template']])('does not disclose another send for %s/%s/%s', (caller, broker, template) => {
  expect(existingInvitationSend(prior, caller, broker, template)).toBeNull();
});