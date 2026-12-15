import { describe, expect, it } from 'vitest';
import { LOGIN_CODE_PATTERN, leadInWorkspace, memberMaySend, newLoginCode, pairedWabaCredentials, samePhone } from '../../supabase/functions/_shared/outboundSendPolicy';
import { ownedClosingDocPaths } from './sentItemsPolicy';
import { OTP_LENGTH, otpDigits } from './otpPolicy';

describe('who may send in the name of a workspace', () => {
  it('allows client-handling roles and refuses assistants and unknown roles', () => {
    expect(['owner', 'agent', 'managing_broker'].map(memberMaySend)).toEqual([true, true, true]);
    expect(['assistant', 'junior_agent', '', null, undefined].map(memberMaySend)).toEqual([false, false, false, false, false]);
  });
  it('accepts a saved client only inside the verified workspace', () => {
    expect(leadInWorkspace({ workspace_owner_id: 'a' }, 'a')).toBe(true);
    expect(leadInWorkspace({ workspace_owner_id: 'b' }, 'a')).toBe(false);
    expect(leadInWorkspace(null, 'a')).toBe(false);
  });
  it('matches a direct number only to the selected client number', () => {
    expect(samePhone('972501234567', '050-1234567')).toBe(true);
    expect(samePhone('972501234567', '0507654321')).toBe(false);
    expect(samePhone('', '')).toBe(false);
  });
});

describe('Meta template account pairing', () => {
  const env = { wabaId: '111', token: 'platform' };
  it('never combines a saved account id with the platform token', () => {
    expect(pairedWabaCredentials({ waba_id: '999' }, env)).toBeNull();
  });
  it('uses a saved account only with its own token, else the platform pair', () => {
    expect(pairedWabaCredentials({ waba_id: '999', access_token: 'own' }, env)).toEqual({ wabaId: '999', token: 'own' });
    expect(pairedWabaCredentials({}, env)).toEqual({ wabaId: '111', token: 'platform' });
  });
});

describe('sign-in codes', () => {
  it('are always six digits', () => {
    expect(newLoginCode(42)).toBe('000042');
    expect(newLoginCode(4_294_967_295)).toHaveLength(6);
    expect(LOGIN_CODE_PATTERN.test('1234')).toBe(false);
    expect(LOGIN_CODE_PATTERN.test('123456')).toBe(true);
    expect(OTP_LENGTH).toBe(6);
    expect(otpDigits('12 34-5678')).toBe('123456');
  });
});

describe('files removed with a deleted signing document', () => {
  const row = { id: 'doc', user_id: 'me', pdf_path: 'me/doc.pdf', signed_pdf_path: 'me/doc.signed.pdf' };
  it('removes only the document own files', () => {
    expect(ownedClosingDocPaths(row)).toEqual(['me/doc.pdf', 'me/doc.signed.pdf']);
  });
  it('ignores a path that points at another office or document', () => {
    expect(ownedClosingDocPaths({ ...row, pdf_path: 'other/doc.pdf', signed_pdf_path: 'me/else.signed.pdf' })).toEqual([]);
  });
});
