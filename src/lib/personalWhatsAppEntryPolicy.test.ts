import { describe, expect, it } from 'vitest';
import { personalWaEntryAction, personalWaRecipientKey } from './personalWhatsAppEntryPolicy';

const disconnectedStages = [undefined, 'trial_offer', 'unpaid', 'payment_pending', 'link'] as const;

describe('personal WhatsApp campaign entries', () => {
  it('opens setup from the personal WhatsApp heading until connected', () => {
    for (const stage of disconnectedStages) expect(personalWaEntryAction(stage, 'personal')).toEqual({ intent: 'personal', openSetup: true });
    expect(personalWaEntryAction('connected', 'personal').openSetup).toBe(false);
  });

  it('opens setup from WhatsApp contacts without losing the contact intent', () => {
    for (const stage of disconnectedStages) expect(personalWaEntryAction(stage, 'contact')).toEqual({ intent: 'contact', openSetup: true });
  });

  it('opens setup from groups without losing the group intent', () => {
    for (const stage of disconnectedStages) expect(personalWaEntryAction(stage, 'group')).toEqual({ intent: 'group', openSetup: true });
  });

  it('opens setup from stories without losing the story intent', () => {
    for (const stage of disconnectedStages) expect(personalWaEntryAction(stage, 'status')).toEqual({ intent: 'status', openSetup: true });
  });

  it('keeps every connected entry in its selected campaign instead of reopening setup', () => {
    for (const intent of ['personal', 'contact', 'group', 'status'] as const) {
      expect(personalWaEntryAction('connected', intent)).toEqual({ intent, openSetup: false });
    }
  });

  it('replaces recipient caches when the connected account or instance changes', () => {
    const original = personalWaRecipientKey('contacts', 'workspace', 'user-a', '100');
    expect(personalWaRecipientKey('contacts', 'workspace', 'user-a', '200')).not.toEqual(original);
    expect(personalWaRecipientKey('contacts', 'workspace', 'user-b', '100')).not.toEqual(original);
    expect(personalWaRecipientKey('groups', 'workspace', 'user-a', '100')).not.toEqual(original);
    expect(personalWaRecipientKey('contacts', 'workspace', 'user-a', '100')).toEqual(original);
  });
});
