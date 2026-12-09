import { describe, expect, it } from 'vitest';
import { personalWaCampaignInput, personalWaContactId, PERSONAL_WA_LIMITS, personalWaGap, personalWaNextTime } from './personalWhatsAppCampaignPolicy';
const base = { workspace: '00000000-0000-4000-8000-000000000001', batch: '00000000-0000-4000-8000-000000000002', kind: 'group' as const, targets: [{ id: '120363001@g.us', name: 'קבוצה' }], message: 'נכס חדש', acknowledged: true };
describe('personal WhatsApp launch safeguards', () => {
  it('rejects an attachment owned by another account', () => {
    const media = { path: '00000000-0000-4000-8000-000000000009/00000000-0000-4000-8000-000000000003.pdf', name: 'נכס.pdf', mime: 'application/pdf', size: 100 };
    expect(personalWaCampaignInput.safeParse({ ...base, media }).success).toBe(false);
    expect(personalWaCampaignInput.safeParse({ ...base, media: { ...media, path: `${base.workspace}/00000000-0000-4000-8000-000000000003.pdf` } }).success).toBe(true);
  });
  it('requires explicit acknowledgement on each launch', () => { expect(personalWaCampaignInput.safeParse({ ...base, acknowledged: false }).success).toBe(false); expect(personalWaCampaignInput.safeParse(base).success).toBe(true); });
  it('caps each launch at ten group targets', () => { expect(personalWaCampaignInput.safeParse({ ...base, targets: Array.from({ length: 11 }, (_, i) => ({ id: `${12000 + i}@g.us`, name: 'קבוצה' })) }).success).toBe(false); });
  it('does not route a private phone as a group', () => { expect(personalWaCampaignInput.safeParse({ ...base, targets: [{ id: '972501111111@c.us', name: 'פרטי' }] }).success).toBe(false); });
  it('rejects duplicate group destinations', () => { expect(personalWaCampaignInput.safeParse({ ...base, targets: [...base.targets, ...base.targets] }).success).toBe(false); });
  it('limits text Status to 500 characters', () => { expect(personalWaCampaignInput.safeParse({ ...base, kind: 'status', targets: [{ id: 'status', name: 'סטורי' }], message: 'א'.repeat(501) }).success).toBe(false); });
  it('sets a twenty-attempt daily ceiling', () => expect(PERSONAL_WA_LIMITS.daily).toBe(20));
  it('sets a three-Status daily ceiling', () => expect(PERSONAL_WA_LIMITS.statusDaily).toBe(3));
  it('uses jitter within 120–300 seconds', () => { expect(personalWaGap(0)).toBe(120); expect(personalWaGap(1)).toBe(300); });
  it('reserves a thirty-minute campaign cooldown', () => expect(PERSONAL_WA_LIMITS.campaignGapMinutes).toBe(30));
  it('countdown obeys the persisted account gate after a late send', () => expect(personalWaNextTime('2026-11-29T12:00:00Z', '2026-11-29T12:05:00Z')).toBe('2026-11-29T12:05:00.000Z'));
  it('accepts Israeli contacts only for the contact kind', () => { expect(personalWaCampaignInput.safeParse({ ...base, kind: 'contact', targets: [{ id: '972501111111@c.us', name: 'פרטי' }] }).success).toBe(true); expect(personalWaCampaignInput.safeParse({ ...base, kind: 'contact' }).success).toBe(false); });
  it('normalizes Excel phone formats to personal chat ids', () => { expect(personalWaContactId('050-111-1111')).toBe('972501111111@c.us'); expect(personalWaContactId('+972 50 1111111')).toBe('972501111111@c.us'); expect(personalWaContactId('12')).toBeNull(); });
});
describe('personal WhatsApp repeat posting', () => {
  const b = { workspace: '00000000-0000-4000-8000-000000000001', batch: '00000000-0000-4000-8000-000000000002', kind: 'group' as const, targets: [{ id: '120363001@g.us', name: 'קבוצה' }], message: 'נכס חדש', acknowledged: true };
  it('allows repeats for groups and story only', () => {
    const repeat = { everyHours: 24, batches: ['00000000-0000-4000-8000-000000000003'] };
    expect(personalWaCampaignInput.safeParse({ ...b, repeat }).success).toBe(true);
    expect(personalWaCampaignInput.safeParse({ ...b, kind: 'contact', targets: [{ id: '972501111111@c.us', name: 'א' }], repeat }).success).toBe(false);
  });
  it('caps repeats at ten posts in total', () => {
    expect(personalWaCampaignInput.safeParse({ ...b, repeat: { everyHours: 1, batches: Array.from({ length: 10 }, (_, i) => `00000000-0000-4000-8000-0000000001${String(i).padStart(2, '0')}`) } }).success).toBe(false);
  });
  it('rejects using the group repeat process for story targets and vice versa', () => {
    const repeat = { engine: 'group', everyHours: 24, batches: ['00000000-0000-4000-8000-000000000003'] };
    expect(personalWaCampaignInput.safeParse({ ...b, repeat }).success).toBe(true);
    const story = { ...b, kind: 'status', targets: [{ id: 'status', name: 'סטורי' }] };
    expect(personalWaCampaignInput.safeParse({ ...story, repeat }).success).toBe(false);
    expect(personalWaCampaignInput.safeParse({ ...story, repeat: { ...repeat, engine: 'status' } }).success).toBe(true);
    expect(personalWaCampaignInput.safeParse({ ...b, repeat: { ...repeat, engine: 'status' } }).success).toBe(false);
  });
});
