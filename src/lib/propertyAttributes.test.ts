import { describe,expect,it } from 'vitest';
import { effectiveWhatsApp,formattedNumber,normalizePropertyAttributes } from './propertyAttributes';
import { mergeScannedMarketListing } from '../../supabase/functions/_shared/marketListingMerge';
import { buyerFactEnrichmentCandidates } from '../../supabase/functions/_shared/buyerFactEnrichment';
import { normalizeBuyerProperty,buyerPropertyMatches } from './buyerMatching';
describe('shared property and contact facts',() => {
  it('formats thousands and both budget bounds without changing decimals',() => {
    expect(formattedNumber('2500000-4000000')).toBe('2,500,000-4,000,000');
    expect(formattedNumber('1050.5')).toBe('1,050.5');
    expect(formattedNumber('4.5')).toBe('4.5');
    expect(formattedNumber('מרפסת, חניה ותקציב 2500000')).toBe('מרפסת, חניה ותקציב 2,500,000');
  });
  it('WhatsApp mirrors phone until an explicit distinct number is saved',() => {
    expect(effectiveWhatsApp({phone_number:'972501234567'})).toBe('972501234567');
    expect(effectiveWhatsApp({phone_number:'972501234567',preferences:{whatsapp_number:'972521234567'}})).toBe('972521234567');
  });
  it('retains 105 square meters and known amenities when a sparse feed refresh has no details',() => {
    expect(mergeScannedMarketListing({sqm:105,price:2500000,attributes:{parking:true,mamad:true},photos:['photo']},{sqm:null,price:2600000,attributes:{},photos:[]})).toMatchObject({sqm:105,price:2600000,attributes:{parking:true,mamad:true},photos:['photo']});
  });
  it('preserves explicit negative property facts rather than old positive values',() => {
    expect(mergeScannedMarketListing({attributes:{pets:true}},{attributes:{pets:false}})).toEqual({attributes:{pets:false}});
  });
  it('imports old listing extras and Yad2 counts into canonical requirement keys',() => {
    expect(normalizePropertyAttributes({extras:{safe_room:true},parkingSpacesCount:2})).toMatchObject({mamad:true,parking:true,parking_count:2});
    const property = normalizeBuyerProperty({id:'a',features:[{property_type:'apartment',extras:{safe_room:true,parking:true}}]},'crm');
    expect(buyerPropertyMatches({mamad:true,parking:true,property_type:'apartment'},property)).toBe(true);
  });
  it('requires every selected proximity and rejects unknown surroundings',() => {
    const property = normalizeBuyerProperty({id:'a',attributes:{proximity:['גן ילדים','תחנת רכבת']}},'crm');
    expect(buyerPropertyMatches({proximity:['גן ילדים','תחנת רכבת']},property)).toBe(true);
    expect(buyerPropertyMatches({proximity:['בית ספר יסודי']},property)).toBe(false);
    expect(buyerPropertyMatches({proximity:['גן ילדים']},normalizeBuyerProperty({id:'b'},'yad2'))).toBe(false);
  });
  it('fetches missing requested facts only for plausible buyer candidates',() => {
    const rows=[{external_id:'over-budget',price:5000000,sqm:null},{external_id:'candidate',price:3500000,sqm:null},{external_id:'known',price:3500000,sqm:105}];
    expect(buyerFactEnrichmentCandidates(rows,{max_price:4000000,sqm_min:105}).map(row => row.external_id)).toEqual(['candidate']);
  });
});