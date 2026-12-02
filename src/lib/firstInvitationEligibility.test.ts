import { expect, it } from 'vitest';
import { firstInvitationBlock } from '../../supabase/functions/_shared/firstInvitationEligibility';

it('permits only an uninvited onboarding account that has never signed in', () => {
  expect(firstInvitationBlock({}, null)).toBeNull();
});
it('blocks an Auth login even before the onboarding login is recorded', () => {
  expect(firstInvitationBlock({}, '2026-12-02T16:57:00Z')?.code).toBe('already_active');
});
it('blocks the recorded onboarding login', () => {
  expect(firstInvitationBlock({ first_login_at: '2026-12-02T16:57:00Z' }, null)?.code).toBe('already_active');
});
it('blocks an already recorded first invitation', () => {
  expect(firstInvitationBlock({ first_invitation_at: '2026-12-02T16:57:00Z' }, null)?.code).toBe('already_invited');
});
it('blocks provider acceptance before the delivery timestamp is recorded', () => {
  expect(firstInvitationBlock({ invitation_message_id: 'accepted-meta-id' }, null)?.code).toBe('already_invited');
});
it('never permits an account outside managed onboarding', () => {
  expect(firstInvitationBlock(null, null)?.code).toBe('not_onboarding');
});
it('permits a fresh explicitly restarted journey without erasing the real Auth login', () => {
  expect(firstInvitationBlock({ invitation_restart_at: '2026-12-02T17:07:00Z' }, '2026-12-01T16:57:00Z')).toBeNull();
});
it('still blocks a new invitation or new login after the explicit restart', () => {
  expect(firstInvitationBlock({ invitation_restart_at: '2026-12-02T17:07:00Z', invitation_message_id: 'new-invitation' }, '2026-12-01T16:57:00Z')?.code).toBe('already_invited');
  expect(firstInvitationBlock({ invitation_restart_at: '2026-12-02T17:07:00Z', first_login_at: '2026-12-02T17:08:00Z' }, '2026-12-01T16:57:00Z')?.code).toBe('already_active');
  expect(firstInvitationBlock({ invitation_restart_at: '2026-12-02T17:07:00Z' }, '2026-12-02T17:08:00Z')?.code).toBe('already_active');
});