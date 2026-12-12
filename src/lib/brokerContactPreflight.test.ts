import { describe, expect, it } from 'vitest';
import { brokerContactReviewState, discoveryMobile, type BrokerContactPreflightRow } from './brokerContactPreflight';

const row: BrokerContactPreflightRow = {
  user_id: 'broker', full_name: 'מתווך', phone: null, listing_id: 'listing', source_url: 'https://www.yad2.co.il/realestate/item/abc',
  discovery_status: null, discovery_source: null, discovery_at: null,
  inquiry_status: null, inquiry_source: null, inquiry_error: null, inquiry_target: null, inquiry_text: null, inquiry_at: null,
};
describe('controlled broker contact preflight', () => {
  it('formats an Israeli mobile as 05X XXX XXXX', () => {
    expect(discoveryMobile('+972-50-123-4567')).toBe('050 123 4567');
    expect(discoveryMobile('03 123 4567')).toBeNull();
  });
  it('requires approval even when no prior inspection exists', () => {
    expect(brokerContactReviewState(row)).toBe('awaiting_approval');
  });
  it('does not infer a missing chat number from missing HTML contact', () => {
    expect(brokerContactReviewState({ ...row, discovery_status: 'not_found', discovery_source: row.source_url })).toBe('html_checked');
  });
  it('skips a recorded numberless reply for the same source', () => {
    expect(brokerContactReviewState({ ...row, inquiry_status: 'needs_manual', inquiry_source: row.source_url, inquiry_error: 'no_personal_number' })).toBe('no_reply_number');
  });
  it('does not reuse a numberless reply from another ad', () => {
    expect(brokerContactReviewState({ ...row, inquiry_status: 'needs_manual', inquiry_source: 'other', inquiry_error: 'no_personal_number' })).toBe('awaiting_approval');
  });
  it('does not treat an uncertain or timed out send as a negative reply', () => {
    expect(brokerContactReviewState({ ...row, inquiry_status: 'needs_manual', inquiry_source: row.source_url, inquiry_error: 'reply_timeout_or_unknown_send' })).toBe('awaiting_approval');
  });
  it('excludes cards without their own saved source', () => {
    expect(brokerContactReviewState({ ...row, listing_id: null, source_url: null })).toBe('no_source');
  });
});