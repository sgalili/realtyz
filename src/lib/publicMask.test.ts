import { describe, expect, it } from 'vitest';
import { toPublicCard } from '../../supabase/functions/_shared/publicMask';

const row = (contact_options: Record<string, unknown>, tiers = { one: 0, two: 0, three: 0 }) => ({
  id: 'listing-1',
  contact_options,
  affiliate_tier1_amount: tiers.one,
  affiliate_tier2_amount: tiers.two,
  affiliate_tier3_amount: tiers.three,
});

describe('public contact option visibility', () => {
  it('preserves explicit false even when a legacy price exists', () => {
    const card = toPublicCard(row({ phone: false, whatsapp: false, digital: false }, { one: 10, two: 10, three: 10 }));
    expect(card.contact_options).toMatchObject({ phone: false, whatsapp: false, digital: false });
  });

  it('keeps missing flags undefined so expanded-card defaults can apply', () => {
    const card = toPublicCard(row({ questions: ['תקציב?'] }));
    expect(card.contact_options?.['phone']).toBeUndefined();
    expect(card.contact_options?.['whatsapp']).toBeUndefined();
    expect(card.contact_options?.['digital']).toBeUndefined();
    expect(card.contact_options?.['questions']).toEqual(['תקציב?']);
  });

  it('keeps explicit true and price-enabled options visible', () => {
    const card = toPublicCard(row({ phone: true }, { one: 10, two: 20, three: 0 }));
    expect(card.contact_options).toMatchObject({ phone: true, whatsapp: true, digital: true });
  });
});
