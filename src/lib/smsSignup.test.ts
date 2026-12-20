import { describe, it, expect, vi } from 'vitest';
import { supabase } from '@/integrations/supabase/client';
import { smsSignupSchema, signupDetailsValid, israeliMobile, signupTypes, formatAuthMobile, signupRpc } from './smsSignup';
describe('SMS signup rules', () => {
  it('limits auth mobile entry to ten digits with a hyphen after digit three', () => {
    expect(formatAuthMobile('054123456789')).toBe('054-1234567');
    expect(formatAuthMobile('054-1234567')).toBe('054-1234567');
    expect(formatAuthMobile('05')).toBe('05');
  });
  const valid = { firstName: 'שי', lastName: 'גלילי', gender: 'male', phone: '+972541234567' };
  it('requires two letters only in each separate name', () => {
    expect(smsSignupSchema.safeParse(valid).success).toBe(true);
    for (const firstName of ['ש', 'שי2', 'שי גל']) expect(smsSignupSchema.safeParse({ ...valid, firstName }).success).toBe(false);
    for (const lastName of ['ג', 'גלילי3']) expect(smsSignupSchema.safeParse({ ...valid, lastName }).success).toBe(false);
  });
  it('requires selected gender', () => { expect(smsSignupSchema.safeParse({ ...valid, gender: '' }).success).toBe(false); });
  it('accepts local and international Israeli mobile only', () => {
    expect(israeliMobile.parse('054-1234567')).toBe('972541234567');
    expect(israeliMobile.parse('+972 54 1234567')).toBe('972541234567');
    expect(israeliMobile.safeParse('03-1234567').success).toBe(false);
    expect(israeliMobile.safeParse('+15551234567').success).toBe(false);
    expect(israeliMobile.safeParse('054abc1234567').success).toBe(false);
  });
  it('offers the five original types plus the marketing agency', () => { expect([...signupTypes]).toEqual(['property_owner', 'property_seeker', 'broker', 'developer', 'partner', 'marketing_company']); });
  it('requires a company name and service area for a marketing agency', () => { expect(signupDetailsValid('marketing_company', { company_name: 'שיווק', service_area: '' })).toBe(false); expect(signupDetailsValid('marketing_company', { company_name: 'שיווק', service_area: 'כל הארץ' })).toBe(true); });
  it.each([
    ['property_owner', { deal_type: 'sale', property_area: 'תל אביב', property_type: 'דירה' }],
    ['property_seeker', { search_area: 'חיפה', budget: '5000' }],
    ['broker', { office_name: 'משרד', service_area: 'חיפה' }],
    ['developer', { company_name: 'חברה', main_project: 'https://www.yad2.co.il/yad1/developers/1000000' }],
    ['partner', { marketing_channel: 'פייסבוק' }],
  ] as const)('requires essential fields for %s', (type, fields) => {
    expect(signupDetailsValid(type, fields)).toBe(true);
    expect(signupDetailsValid(type, {})).toBe(false);
  });
  it('requires positive buyer budget', () => { expect(signupDetailsValid('property_seeker', { search_area: 'חיפה', budget: '0' })).toBe(false); });
  it('rejects scientific notation that the server cannot save', () => {
    expect(signupDetailsValid('property_seeker', { search_area: 'חיפה', budget: '1e5' })).toBe(false);
  });
  it('calls signup with the client context rather than losing its rest property', async () => {
    let calledWithClient = false;
    const client = supabase as unknown as { rpc: (this: unknown, name: string, args: Record<string, unknown>) => Promise<{ data: { ok: boolean } | null; error: null }> };
    const spy = vi.spyOn(client, 'rpc').mockImplementation(function (this: unknown) {
      calledWithClient = this === supabase;
      return Promise.resolve({ data: { ok: true }, error: null });
    });
    try {
      await signupRpc('complete_sms_signup_details', { _type: 'property_owner', _details: { deal_type: 'sale', property_area: 'חיפה', property_type: 'דירה' } });
      expect(calledWithClient).toBe(true);
    } finally { spy.mockRestore(); }
  });
  it('requires an owner sale or rent choice', () => {
    const fields = { property_area: 'חיפה', property_type: 'דירה' };
    expect(signupDetailsValid('property_owner', fields)).toBe(false);
    expect(signupDetailsValid('property_owner', { ...fields, deal_type: 'rent' })).toBe(true);
    expect(signupDetailsValid('property_owner', { ...fields, deal_type: 'other' })).toBe(false);
  });
  it('lets developers finish signup without a project link', () => {
    expect(signupDetailsValid('developer', { company_name: 'חברה', main_project: '' })).toBe(true);
  });
  it('requires a Yad2 developer page rather than a project name', () => {
    expect(signupDetailsValid('developer', { company_name: 'חברה', main_project: 'פרויקט' })).toBe(false);
    expect(signupDetailsValid('developer', { company_name: 'חברה', main_project: 'https://example.com/yad1/developers/1000000' })).toBe(false);
  });
});