import { describe, expect, it } from 'vitest';
import { isPendingSignatureStatus, signatureStatusHebrew } from './signatureStatus';

describe('signature status presentation', () => {
  it('translates awaiting_signature and never exposes an unknown English status', () => {
    expect(signatureStatusHebrew('awaiting_signature')).toBe('ממתין לחתימה');
    expect(signatureStatusHebrew('waiting_for_customer')).toBe('סטטוס לא ידוע');
  });

  it('counts awaiting_signature as pending', () => {
    expect(isPendingSignatureStatus('awaiting_signature')).toBe(true);
    expect(isPendingSignatureStatus('signed')).toBe(false);
  });
});
