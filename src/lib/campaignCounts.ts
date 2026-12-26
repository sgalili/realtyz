import { collapseCampaignCards } from '@/lib/campaignCardHandling';

export type CampaignCountRow = {
  id: string;
  campaign_name: string;
  channel: string;
  created_at: string;
  status?: string | null;
  series_id?: string | null;
  group_ids?: string[] | null;
  recipient_count?: number;
};

const UNSENT = new Set(['scheduled', 'pending', 'queued']);

/** Counts the persisted cards in "פורסמו", after recipient grouping and series collapsing. */
export function countPersistedCampaignCards(rows: CampaignCountRow[]): number {
  const grouped = new Map<string, CampaignCountRow>();
  for (const row of rows) {
    const key = `${row.campaign_name}|${row.channel}|${row.created_at}`;
    const existing = grouped.get(key);
    if (existing) {
      existing.recipient_count = (existing.recipient_count ?? 1) + 1;
      if (!existing.series_id && row.series_id) existing.series_id = row.series_id;
      if (!existing.status && row.status) existing.status = row.status;
    } else {
      grouped.set(key, { ...row, recipient_count: 1 });
    }
  }
  return countGroupedCampaignCards([...grouped.values()]);
}

/** Same count for rows the database already grouped: one row per campaign name, channel and creation time. */
export function countGroupedCampaignCards(rows: CampaignCountRow[]): number {
  const published = rows.filter(row => !UNSENT.has(String(row.status ?? '').toLowerCase()));
  return collapseCampaignCards(published.map(row => ({ ...row, group_ids: row.group_ids ?? [] }))).length;
}
