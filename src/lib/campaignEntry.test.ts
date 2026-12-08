import { describe, expect, it } from 'vitest';
import { campaignLandingTab, newCampaignSearch, campaignHeroCanCreate } from './campaignEntry';

describe('new campaign entry', () => {
  it('always starts channel selection without stale channel, recipients, scheduling or property context', () => {
    expect(newCampaignSearch().toString()).toBe('tab=create');
    expect(newCampaignSearch().has('channel')).toBe(false);
  });
});

describe('campaign landing policy', () => {
  it('hides the plus in channel selection and configuration, even with history', () => {
    expect(campaignHeroCanCreate(new URLSearchParams('tab=create'), true)).toBe(false);
    expect(campaignHeroCanCreate(new URLSearchParams('tab=broadcast'), true)).toBe(false);
    expect(campaignHeroCanCreate(new URLSearchParams(), false)).toBe(false);
    expect(campaignHeroCanCreate(new URLSearchParams(), undefined)).toBe(false);
  });
  it('offers creation from history and the actionable calendar', () => {
    expect(campaignHeroCanCreate(new URLSearchParams('tab=published'), true)).toBe(true);
    expect(campaignHeroCanCreate(new URLSearchParams('tab=calendar'), true)).toBe(true);
  });
  it.each(['create', 'published', 'broadcast', 'calendar'] as const)('honors explicit %s before activity resolves', (tab) => {
    expect(campaignLandingTab(new URLSearchParams({ tab }), undefined)).toBe(tab);
    expect(campaignLandingTab(new URLSearchParams({ tab }), false)).toBe(tab);
    expect(campaignLandingTab(new URLSearchParams({ tab }), true)).toBe(tab);
  });
  it.each(['whatsapp', 'sms', 'email', 'ivr', 'ai-call'])('honors %s deep links', (channel) => {
    expect(campaignLandingTab(new URLSearchParams({ channel }), undefined)).toBe('broadcast');
  });
  it.each(['facebook', 'instagram'])('honors %s deep links', (channel) => {
    expect(campaignLandingTab(new URLSearchParams({ channel }), true)).toBe('create');
  });
  it('lets an explicit tab override a channel', () => {
    expect(campaignLandingTab(new URLSearchParams('tab=published&channel=facebook'), false)).toBe('published');
  });
  it('waits for confirmation; unknown and errors are not empty', () => {
    expect(campaignLandingTab(new URLSearchParams(), undefined)).toBeNull();
    expect(campaignLandingTab(new URLSearchParams('tab=invalid'), undefined)).toBeNull();
  });
  it('defaults to the picker only after confirmed zero records', () => {
    expect(campaignLandingTab(new URLSearchParams(), false)).toBe('create');
  });
  it('keeps any activity, including queued/failed records, in history', () => {
    expect(campaignLandingTab(new URLSearchParams(), true)).toBe('published');
  });
});
