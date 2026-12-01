import { describe, expect, it } from 'vitest';
import { invitationStatus } from './RitaChatsManager';

const base = { broker_id: 'b', stage: 'outreach_accepted', voice_status: 'not_requested', call_status: 'not_scheduled', opted_out_at: null, first_otp_login_at: null };
describe('invitationStatus', () => {
  it('opt-out wins over every other progress', () => expect(invitationStatus({ ...base, opted_out_at: 'x', first_otp_login_at: 'y' })).toBe('הסיר את עצמו'));
  it('shows a sent voice note', () => expect(invitationStatus({ ...base, stage: 'interested', voice_status: 'sent' })).toBe('הודעה קולית נשלחה'));
  it('shows a positive reply before voice is sent', () => expect(invitationStatus({ ...base, stage: 'interested', voice_status: 'pending' })).toBe('הגיב בחיוב'));
  it('no journey means no status', () => expect(invitationStatus(undefined)).toBeNull());
});
