import { describe, expect, it } from 'vitest';
import { ritaCallScope } from './ritaAppAssistant.server';

const owner = '11111111-1111-1111-1111-111111111111';
const base = { workspace_owner_id: owner, lead_id: null, lead_phone: '+972501234567', source_context: { requested_by: owner } };

describe('ritaCallScope', () => {
  it('gives full account data only to the owner on their own phone', () => {
    expect(ritaCallScope(base, '0501234567').mode).toBe('owner');
  });
  it('never exposes account data when the callee phone differs', () => {
    expect(ritaCallScope(base, '0509999999').mode).toBe('public');
  });
  it('keeps calls to a lead lead-facing', () => {
    expect(ritaCallScope({ ...base, lead_id: '22222222-2222-2222-2222-222222222222' }, '0501234567').mode).toBe('lead');
  });
  it('treats service-placed and test calls as public', () => {
    expect(ritaCallScope({ ...base, source_context: { requested_by: 'trusted_service' } }, '0501234567').mode).toBe('public');
    expect(ritaCallScope({ ...base, source_context: { requested_by: owner, test_scenario: 'x' } }, '0501234567').mode).toBe('public');
  });
  it('an in-app voice call answers as the signed-in user who opened it, with their own permissions', () => {
    const r = ritaCallScope({ ...base, lead_phone: null, source_context: { requested_by: '33333333-3333-3333-3333-333333333333', channel: 'app_voice' } }, null);
    expect(r.mode).toBe('member');
    expect(r.actor).toBe('33333333-3333-3333-3333-333333333333');
  });
});
