import { describe, expect, it } from 'vitest';
import { approvedCampaignGenderTemplate } from '../../supabase/functions/_shared/waCampaignGender';
const base = { name: 'reengagement', language: 'he', status: 'APPROVED', body_text: 'שלום {{first_name}}, האם אתה עדיין מחפש נכס?' };
const female = { ...base, name: 'reengagement_female', body_text: 'שלום {{first_name}}, האם את עדיין מחפשת נכס?' };
describe('approved campaign gender variants', () => {
  it('uses saved female gender and preserves the exact approved feminine literal', () => {
    expect(approvedCampaignGenderTemplate(base, [base, female], 'female')).toEqual(female);
    expect(base.body_text).toBe('שלום {{first_name}}, האם אתה עדיין מחפש נכס?');
  });
  it('defaults unknown gender to male', () => { expect(approvedCampaignGenderTemplate(base, [base, female], null)).toEqual(base); });
  it('blocks an unapproved or incompatible feminine variant rather than rewriting the approved masculine body', () => {
    expect(approvedCampaignGenderTemplate(base, [base, { ...female, status: 'PENDING' }], 'female')).toBeNull();
    expect(approvedCampaignGenderTemplate(base, [base, { ...female, body_text: 'שלום {{different}}, האם את מחפשת?' }], 'female')).toBeNull();
  });
  it('preserves neutral approved wording for either gender', () => {
    const neutral = { ...base, body_text: 'שלום {{first_name}}, אפשר לקבל כאן פרטים נוספים על הנכס.' };
    expect(approvedCampaignGenderTemplate(neutral, [neutral], 'female')).toEqual(neutral);
    expect(approvedCampaignGenderTemplate(neutral, [neutral], 'male')).toEqual(neutral);
  });
});
