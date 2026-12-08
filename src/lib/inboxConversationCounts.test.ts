import { describe, expect, it } from 'vitest';
import { CRM_IMPORT_ACTIVITY } from './crmImport';
import { countUnifiedConversations } from './inboxConversationCounts';

const empty = { leads: [], messages: [], crmActivities: [], orphanMessages: [] };

describe('unified inbox conversation count', () => {
  it('merges duplicate lead rows and an orphan thread with the same phone', () => {
    expect(countUnifiedConversations({
      leads: [
        { id: 'a', full_name: 'דנה', phone_number: '050-1234567' },
        { id: 'b', full_name: 'דנה לוי', phone_number: '972501234567' },
      ],
      messages: [{ lead_id: 'a' }, { lead_id: 'b' }],
      crmActivities: [],
      orphanMessages: [{ metadata: { sender_phone: '0501234567' } }],
    })).toBe(1);
  });

  it('includes imported history and a new orphan conversation, but not an empty CRM card', () => {
    expect(countUnifiedConversations({
      leads: [
        { id: 'imported', full_name: 'לקוח מיובא', phone_number: '0521111111' },
        { id: 'empty', full_name: 'כרטיס ריק', phone_number: '0522222222' },
      ],
      messages: [],
      crmActivities: [{ action_type: CRM_IMPORT_ACTIVITY, metadata: { lead_id: 'imported' } }],
      orphanMessages: [{ metadata: { sender_phone: '0533333333' } }],
    })).toBe(2);
  });

  it('returns zero when no displayed conversation qualifies', () => {
    expect(countUnifiedConversations({
      ...empty,
      leads: [{ id: 'empty', full_name: 'כרטיס ריק', phone_number: '0522222222' }],
    })).toBe(0);
  });
});
