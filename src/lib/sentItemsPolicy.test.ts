import { describe, expect, it } from 'vitest';
import { canDeleteOfficialSentStatus, canDeletePersonalSentStatus, canDeleteSentDocument } from './sentItemsPolicy';

describe('permanent sent-item deletion rules', () => {
  it('never deletes official messages that are still queued or processing', () => {
    expect(canDeleteOfficialSentStatus('pending')).toBe(false);
    expect(canDeleteOfficialSentStatus('processing')).toBe(false);
    expect(canDeleteOfficialSentStatus('sent')).toBe(true);
    expect(canDeleteOfficialSentStatus('failed')).toBe(true);
  });

  it('never deletes personal jobs that can still be dispatched', () => {
    expect(canDeletePersonalSentStatus('pending')).toBe(false);
    expect(canDeletePersonalSentStatus('processing')).toBe(false);
    expect(canDeletePersonalSentStatus('completed')).toBe(true);
    expect(canDeletePersonalSentStatus('cancelled')).toBe(true);
  });

  it('deletes every document actually sent, including signed and approved copies', () => {
    expect(canDeleteSentDocument({ sent_at: null, status: 'sent' })).toBe(false);
    expect(canDeleteSentDocument({ sent_at: '2026-12-08T00:00:00Z', status: 'sent' })).toBe(true);
    expect(canDeleteSentDocument({ sent_at: '2026-12-08T00:00:00Z', status: 'viewed' })).toBe(true);
    expect(canDeleteSentDocument({ sent_at: '2026-12-08T00:00:00Z', status: 'signed' })).toBe(true);
    expect(canDeleteSentDocument({ sent_at: '2026-12-08T00:00:00Z', status: 'approved' })).toBe(true);
  });
});
