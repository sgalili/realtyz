import { describe, expect, it } from 'vitest';
import { messageFailureReason } from './chatReceipts';

describe('message failure disclosure', () => {
  it('explains the WhatsApp 24-hour failure in Hebrew', () => {
    expect(messageFailureReason({ status_errors: [{ code: 131047, title: 'Re-engagement message' }] })).toContain('24');
    expect(messageFailureReason({ status_errors: [{ code: 131047, title: 'Re-engagement message' }] })).toContain('תבנית מאושרת');
  });

  it('explains an undeliverable WhatsApp message without exposing provider English', () => {
    const reason = messageFailureReason({ status_errors: [{ code: 131026, message: 'Message undeliverable' }] });
    expect(reason).toContain('לא הצליח למסור');
    expect(reason).not.toContain('Message');
  });

  it('uses a Hebrew fallback for an unknown provider failure', () => {
    expect(messageFailureReason({ error: 'Unexpected provider exception' })).toBe('שירות ההודעות דיווח שההודעה לא נמסרה. יש לבדוק את החיבור ואת זמינות הנמען ולנסות שוב.');
  });
});
