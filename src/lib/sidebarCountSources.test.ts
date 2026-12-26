import { describe, expect, it } from 'vitest';
import { countConversationThreads, countUnifiedConversations } from '@/lib/inboxConversationCounts';
import { countGroupedCampaignCards, countPersistedCampaignCards } from '@/lib/campaignCounts';
import { parseSidebarCountSources } from '@/lib/sidebarCountSources';

describe('sidebar counters from the compact database summary', () => {
  it('counts conversations exactly like the full download', () => {
    const leads = [
      { id: 'a', full_name: 'דנה', phone_number: '0501111111' },
      { id: 'b', full_name: 'דנה כפולה', phone_number: '972501111111' },
      { id: 'c', full_name: 'יוסי', phone_number: '0502222222' },
      { id: 'd', full_name: 'בלי שיחה', phone_number: '0503333333' },
    ];
    const messages = [{ lead_id: 'a' }, { lead_id: 'b' }, { lead_id: 'c' }];
    const orphanMessages = [{ metadata: { sender_phone: '0502222222' } }, { metadata: { sender_phone: '0504444444' } }, { metadata: { sender_phone: '0504444444' } }];
    const full = countUnifiedConversations({ leads, messages, crmActivities: [], orphanMessages });
    const compact = countConversationThreads(leads.filter(lead => lead.id !== 'd'), ['0502222222', '0504444444']);
    expect(full).toBe(3);
    expect(compact).toBe(full);
  });

  it('counts campaign cards exactly like the full download', () => {
    const at = '2026-12-01T10:00:00+00:00';
    const rows = [
      { id: '1', campaign_name: 'א', channel: 'sms', created_at: at, status: 'sent' },
      { id: '2', campaign_name: 'א', channel: 'sms', created_at: at, status: 'sent' },
      { id: '3', campaign_name: 'ב', channel: 'sms', created_at: '2026-12-02T10:00:00+00:00', status: 'scheduled' },
      { id: '4', campaign_name: 'ג', channel: 'facebook', created_at: '2026-12-03T10:00:00+00:00', status: 'sent' },
    ];
    const grouped = [
      { id: '1', campaign_name: 'א', channel: 'sms', created_at: at, status: 'sent', recipient_count: 2 },
      { id: '3', campaign_name: 'ב', channel: 'sms', created_at: '2026-12-02T10:00:00+00:00', status: 'scheduled', recipient_count: 1 },
      { id: '4', campaign_name: 'ג', channel: 'facebook', created_at: '2026-12-03T10:00:00+00:00', status: 'sent', recipient_count: 1 },
    ];
    expect(countPersistedCampaignCards(rows)).toBe(2);
    expect(countGroupedCampaignCards(grouped)).toBe(2);
  });

  it('reads an empty or broken summary as nothing', () => {
    expect(parseSidebarCountSources(null)).toEqual({ threads: [], orphanPhones: [], campaigns: [], personalWaBatches: 0 });
    expect(parseSidebarCountSources({ personal_wa_batches: 3, threads: [{ id: 'a' }] }).personalWaBatches).toBe(3);
  });
});
