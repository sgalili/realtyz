import { describe, expect, it } from 'vitest';
import { readBrokerInvitationRecipient, bindBrokerInvitationProfilePhone, savedBrokerProfilePhone } from '../../supabase/functions/_shared/brokerInvitationRecipient';
import { requireInvitedBrokerPhone } from '../../supabase/functions/_shared/brokerInvitationAuth';

const brokerId = '00000000-0000-4000-8000-000000000001';
function fixture(personal: string | null = null) {
  const state = { personal, shared: false, otherContacts: 0, readError: false, saveError: false, concurrentPhone: null as string | null, writes: [] as string[] };
  const admin = { from(table: string) {
    let counting = false;
    const query: any = {
      select(_fields: string, options?: { count?: string }) { counting = !!options?.count; return query; },
      eq() { return query; }, neq() { return query; },
      async maybeSingle() {
        return { error: state.readError ? { message: 'offline' } : null, data: table === 'broker_whatsapp_contacts'
          ? state.personal ? { whatsapp_phone: state.personal } : null
          : table === 'broker_whatsapp_shared_numbers' ? state.shared ? { whatsapp_phone: '972527312731' } : null
          : table === 'admin_broker_onboarding' ? { user_id: brokerId, invitation_restart_at: '2026-12-03T06:02:00Z' } : null };
      },
      async upsert(row: { whatsapp_phone: string }, options: { ignoreDuplicates: boolean }) {
        state.writes.push(table);
        if (state.saveError) return { error: { message: 'save failed' } };
        if (state.concurrentPhone) state.personal = state.concurrentPhone;
        if (!state.personal || !options.ignoreDuplicates) state.personal = row.whatsapp_phone;
        return { error: null };
      },
      then(resolve: (value: unknown) => void) { resolve(counting ? { count: state.otherContacts, error: null } : { data: [{ role: 'agent' }], error: null }); },
    };
    return query;
  } };
  return { admin, state };
}

describe('account-bound invitation phone fallback', () => {
  it('uses saved WhatsApp rows displayed on the target profile ahead of its generic phone', async () => {
    const { admin } = fixture();
    const account = { id: brokerId, user_metadata: { profile_contacts: { whatsapps: [{ value: '052-7312731' }] } } };
    expect(await readBrokerInvitationRecipient(admin, brokerId, '0502222222', account)).toEqual({ phone: '972527312731', usesProfilePhone: true });
  });
  it('uses a saved profile phone row when the main phone and WhatsApp rows are empty', () => {
    expect(savedBrokerProfilePhone(brokerId, null, { id: brokerId, user_metadata: { profile_contacts: { phones: [{ value: '052-7312731' }] } } })).toBe('972527312731');
  });
  it('checks remaining rows after malformed or empty WhatsApp values', () => {
    expect(savedBrokerProfilePhone(brokerId, null, { id: brokerId, user_metadata: { profile_contacts: { whatsapps: [null, { value: 12 }, 'bad', '052-7312731'] } } })).toBe('972527312731');
  });
  it.each(['phone', 'phone_number'])('checks saved account metadata %s if contact rows are absent', key => {
    expect(savedBrokerProfilePhone(brokerId, null, { id: brokerId, user_metadata: { [key]: '052-7312731' } })).toBe('972527312731');
  });
  it('checks the saved account phone without changing it', () => {
    const account = { id: brokerId, phone: '972527312731' };
    expect(savedBrokerProfilePhone(brokerId, null, account)).toBe('972527312731');
    expect(account.phone).toBe('972527312731');
  });
  it('never uses another account’s metadata or login phone', () => {
    expect(savedBrokerProfilePhone(brokerId, null, { id: 'other', phone: '052-7312731', user_metadata: { profile_contacts: { whatsapps: ['052-7312731'] } } })).toBeNull();
  });
  it('finds Ben’s 052-7312731 profile number without writing during eligibility', async () => {
    const { admin, state } = fixture();
    expect(await readBrokerInvitationRecipient(admin, brokerId, '052-7312731')).toEqual({ phone: '972527312731', usesProfilePhone: true });
    expect(state.writes).toEqual([]);
  });
  it('prefers personal WhatsApp over the saved profile phone', async () => {
    const { admin, state } = fixture('972502222222');
    expect(await readBrokerInvitationRecipient(admin, brokerId, '052-7312731')).toEqual({ phone: '972502222222', usesProfilePhone: false });
    expect(state.writes).toEqual([]);
  });
  it('binds the fallback only to the invitation contact, leaving account and property tables untouched', async () => {
    const { admin, state } = fixture();
    await bindBrokerInvitationProfilePhone(admin, brokerId, '972527312731');
    expect(state.personal).toBe('972527312731');
    expect(state.writes).toEqual(['broker_whatsapp_contacts']);
  });
  it('allows the profile fallback through the existing account OTP binding after it is saved', async () => {
    const { admin, state } = fixture();
    await bindBrokerInvitationProfilePhone(admin, brokerId, '972527312731');
    // OTP binding counts the intended saved contact itself, not only other contacts.
    state.otherContacts = 1;
    expect(await requireInvitedBrokerPhone(admin, brokerId, '052-7312731')).toBe(true);
  });
  it('never replaces a personal number saved concurrently', async () => {
    const { admin, state } = fixture(); state.concurrentPhone = '972502222222';
    await expect(bindBrokerInvitationProfilePhone(admin, brokerId, '972527312731')).rejects.toThrow('מספר הוואטסאפ השתנה');
    expect(state.personal).toBe('972502222222');
  });
  it('stops before sending if the contact save fails', async () => {
    const { admin, state } = fixture(); state.saveError = true;
    await expect(bindBrokerInvitationProfilePhone(admin, brokerId, '972527312731')).rejects.toThrow('ההזמנה לא נשלחה');
    expect(state.personal).toBeNull();
  });
  it('does not treat a failed contact read as permission to use the profile number', async () => {
    const { admin, state } = fixture(); state.readError = true;
    await expect(readBrokerInvitationRecipient(admin, brokerId, '052-7312731')).rejects.toThrow();
    expect(state.writes).toEqual([]);
  });
  it('rejects known shared office numbers', async () => {
    const { admin, state } = fixture(); state.shared = true;
    await expect(readBrokerInvitationRecipient(admin, brokerId, '052-7312731')).rejects.toThrow('משותף');
  });
  it('rejects another account’s invitation number', async () => {
    const { admin, state } = fixture(); state.otherContacts = 1;
    await expect(readBrokerInvitationRecipient(admin, brokerId, '052-7312731')).rejects.toThrow('משותף');
  });
});