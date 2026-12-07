/** New campaigns discard navigation context, not saved workspace drafts. */
export function newCampaignSearch(): URLSearchParams {
  return new URLSearchParams({ tab: 'create' });
}

export type CampaignLandingTab = 'create' | 'published' | 'calendar' | 'broadcast';

/** null means unresolved/error, never an empty workspace. Explicit links win. */
export function campaignLandingTab(search: URLSearchParams, hasActivity: boolean | undefined): CampaignLandingTab | null {
  const tab = search.get('tab');
  if (tab === 'create' || tab === 'published' || tab === 'calendar' || tab === 'broadcast') return tab;
  const channel = search.get('channel');
  if (channel === 'facebook' || channel === 'instagram') return 'create';
  if (channel === 'whatsapp' || channel === 'sms' || channel === 'email' || channel === 'ivr') return 'broadcast';
  if (hasActivity === undefined) return null;
  return hasActivity ? 'published' : 'create';
}
