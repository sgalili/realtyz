import { describe, expect, it } from 'vitest';
import { BROKER_LOGIN_VOICE_DELAY_MS, selectOutreachSender } from './outreachSender';
describe('authorized outreach sender', () => {
  it('starts the login recording with zero artificial delay', () => expect(BROKER_LOGIN_VOICE_DELAY_MS).toBe(0));
  it('accepts the configured channel without a fixed display number', () => {
    expect(selectOutreachSender([{phone_number_id:'123',access_token:'workspace',display_phone_number:'972500000001'}],{})).toEqual({phoneNumberId:'123',token:'workspace',version:'v25.0'});
  });
  it('skips incomplete rows and uses explicit platform configuration', () => {
    expect(selectOutreachSender([{phone_number_id:'123'}],{phone_number_id:'456',access_token:'platform'})).toEqual({phoneNumberId:'456',token:'platform',version:'v25.0'});
  });
  it('fails closed when no authorized sender is configured', () => expect(selectOutreachSender([{access_token:'partial'}],{})).toBeNull());
});
