import { describe, expect, it } from 'vitest';
import { inviteLockReason } from './brokerInviteGate';

const base = { first_login_at: null, drafts: 0 };
describe('inviteLockReason', () => {
  it('locks while importing', () => expect(inviteLockReason({ ...base, drafts: 3, importing: true }, false)).toBeTruthy());
  it('locks with no properties', () => expect(inviteLockReason(base, false)).toBeTruthy());
  it('opens once properties are loaded', () => expect(inviteLockReason({ ...base, drafts: 2 }, false)).toBeUndefined());
  it('opens with explicit override', () => expect(inviteLockReason(base, true)).toBeUndefined());
  it('never locks developers', () => expect(inviteLockReason({ ...base, is_developer: true }, false)).toBeUndefined());
});
