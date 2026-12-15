import { describe, expect, it } from 'vitest';
import { buildRecordingActivity, buildRecordingCampaigns, buildRecordingDashboard, buildRecordingSeed, RECORDING_REAL_CONTACT } from './demoRecordingSeed';

describe('recording workspace seed', () => {
  const seed = buildRecordingSeed('11111111-2222-3333-4444-555555555555', 'https://toraff.co.il');
  it('uses only the allowed real numbers, all other clients stay fictional', () => {
    const phones = seed.leads.map(l => l.phone_number);
    const yoram = seed.leads.filter(l => l.phone_number === RECORDING_REAL_CONTACT.phone);
    expect(yoram.map(l => l.full_name)).toEqual(['יורם וקנין']);
    for (const p of phones) expect(p === RECORDING_REAL_CONTACT.phone || /^9725000000\d\d$/.test(p)).toBe(true);
  });
  it('keeps Rita off autopilot and links every client to a property', () => {
    expect(seed.leads.every(l => l.ai_autopilot === false && l.rita_mode === 'semi' && !l.is_demo && l.preferences.recording_seed)).toBe(true);
    expect(seed.leadListings).toHaveLength(seed.leads.length);
    expect(seed.leads.every(l => !('lead_category' in l))).toBe(true);
    expect(seed.owners.length).toBeGreaterThan(0);
    expect(seed.listings.every(l => Number(l.affiliate_tier4_amount) > 0)).toBe(true);
    expect(seed.listings.every(l => l.media_photos.every(u => u.startsWith('https://toraff.co.il/demo/properties/')))).toBe(true);
  });
});

describe('recording workspace activity and campaigns', () => {
  const seed = buildRecordingSeed('11111111-2222-3333-4444-555555555555', 'https://toraff.co.il');
  const leads = seed.leads.map(l => ({ id: l.id, full_name: l.full_name, phone_number: l.phone_number, preferences: l.preferences as Record<string, unknown> }));
  const listings = seed.listings.map(l => ({ id: l.id, property_title: l.property_title, address: l.address, city: l.city, deal_type: l.deal_type }));
  it('fills tours, tasks, calls and notes without demo wording and without automatic messages', () => {
    const a = buildRecordingActivity('owner', leads, listings);
    expect(a.tours.length).toBeGreaterThanOrEqual(4);
    expect(a.tours.every(t => t.reminder_sent && t.feedback_sent)).toBe(true);
    expect(a.tasks.length).toBeGreaterThanOrEqual(5);
    expect(a.activity.filter(x => x.action_type === 'interaction').length).toBeGreaterThanOrEqual(3);
    expect(a.activity.filter(x => x.action_type === 'note').length).toBeGreaterThanOrEqual(3);
    expect(JSON.stringify({ a, d: seed.listings.map(l => l.description) })).not.toMatch(/דוגמה|מומצא|הדמיה|להדגמה/);
  });
  it('only completed history goes to fictional numbers; anything still to be sent goes to Yoram alone', () => {
    const rows = buildRecordingCampaigns('owner', 'inst', 'type', leads);
    const pending = rows.filter(r => r.status === 'pending');
    expect(pending.length).toBeGreaterThan(0);
    expect(pending.every(r => r.target_ref === `${RECORDING_REAL_CONTACT.phone}@c.us`)).toBe(true);
    expect(rows.filter(r => r.status === 'completed').length).toBeGreaterThan(5);
  });
  it('fills every dashboard card with chats, spotted listings, matches and alerts, never touching Yoram', () => {
    const d = buildRecordingDashboard('owner', leads, listings);
    const yoram = leads.find(l => l.phone_number === RECORDING_REAL_CONTACT.phone)!.id;
    expect(new Set(d.messages.map(m => m.lead_id)).size).toBeGreaterThanOrEqual(5);
    expect(d.pendingListings.every(l => l.status === 'pending' && !l.slug.startsWith('demo-rec-'))).toBe(true);
    expect(d.matches.length).toBeGreaterThanOrEqual(3);
    expect(d.alerts.length).toBe(3);
    expect(JSON.stringify(d)).not.toContain(yoram);
    expect(JSON.stringify(d)).not.toMatch(/דוגמה|מומצא|הדמיה|להדגמה/);
  });
});
