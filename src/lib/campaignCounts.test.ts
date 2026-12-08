import { describe, expect, it } from 'vitest';
import { countPersistedCampaignCards, type CampaignCountRow } from './campaignCounts';

const row = (id: string, overrides: Partial<CampaignCountRow> = {}): CampaignCountRow => ({
  id,
  campaign_name: 'קמפיין',
  channel: 'facebook',
  created_at: '2026-12-08T10:00:00.000Z',
  status: 'sent',
  ...overrides,
});

describe('persisted campaign card count', () => {
  it('counts one card for multiple recipients of the same campaign', () => {
    expect(countPersistedCampaignCards([row('a'), row('b'), row('c')])).toBe(1);
  });

  it('excludes scheduled, pending and queued records from published cards', () => {
    expect(countPersistedCampaignCards([
      row('sent'),
      row('scheduled', { created_at: '2026-12-08T11:00:00.000Z', status: 'scheduled' }),
      row('pending', { created_at: '2026-12-08T12:00:00.000Z', status: 'pending' }),
      row('queued', { created_at: '2026-12-08T13:00:00.000Z', status: 'queued' }),
    ])).toBe(1);
  });

  it('collapses published slots with one explicit series identity', () => {
    expect(countPersistedCampaignCards([
      row('a', { series_id: 'series-1' }),
      row('b', { created_at: '2026-12-08T10:01:00.000Z', series_id: 'series-1' }),
    ])).toBe(1);
  });

  it('keeps unrelated published campaigns separate', () => {
    expect(countPersistedCampaignCards([
      row('a'),
      row('b', { created_at: '2026-12-08T10:01:00.000Z' }),
    ])).toBe(2);
  });
});
