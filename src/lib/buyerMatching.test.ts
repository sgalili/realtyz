import { describe,expect,it } from 'vitest';
import { buyerPropertyMatches,normalizeBuyerProperty } from './buyerMatching';
const property = normalizeBuyerProperty({id:'one',city:'הרצליה',neighborhood:'מרכז',address:'סוקולוב 20',price:2800000,rooms:4.5,sqm:105,property_type:'apartment',deal_type:'sale',attributes:{parking:true,elevator:true,mamad:true},description:'אחסון אופניים בטוח'},'yad2');
describe('strict automatic buyer matching',() => {
  it('matches all provided location, budget, type, rooms, size and requirements together',() => {
    expect(buyerPropertyMatches({city:'הרצליה',neighborhood:'מרכז',budget_max:2850000,property_type:'דירה',rooms:4.5,sqm_min:100,parking:true,mamad:true,requirements:['אחסון אופניים בטוח']},property)).toBe(true);
  });
  it.each([
    [{budget_max:2799999},'budget'],[{city:'רעננה'},'city'],[{neighborhood:'פיתוח'},'neighborhood'],
    [{rooms_min:5},'rooms'],[{sqm_min:110},'size'],[{property_type:'house'},'property type'],
    [{requirements:['אחסון סירה']},'requirements'],[{elevator:false},'explicit false'],
  ])('does not silently relax %s (%s)',(criteria,_rule) => { expect(buyerPropertyMatches(criteria,property)).toBe(false); });
  it('missing price or an unknown amenity cannot satisfy a hard buyer requirement',() => {
    expect(buyerPropertyMatches({budget_max:3000000},{...property,price:null})).toBe(false);
    expect(buyerPropertyMatches({storage:true},property)).toBe(false);
  });
  it('supports multiple areas without treating a listing in another city as a match',() => {
    expect(buyerPropertyMatches({cities:['הרצליה','רעננה']},property)).toBe(true);
    expect(buyerPropertyMatches({cities:['נתניה','רעננה']},property)).toBe(false);
  });
  it('retains real provenance and strips non-https source links',() => {
    expect(normalizeBuyerProperty({id:'x',source_url:'javascript:alert(1)'},'yad2').url).toBeNull();
    expect(normalizeBuyerProperty({id:'x',source_url:'https://www.yad2.co.il/realestate/item/x'},'yad2').url).toBe('https://www.yad2.co.il/realestate/item/x');
  });
  it('matches only inside a comma-formatted budget range', () => {
    expect(buyerPropertyMatches({budget_range:'3,000,000-4,000,000'},{...property,price:3500000})).toBe(true);
    expect(buyerPropertyMatches({budget_range:'3,000,000-4,000,000'},property)).toBe(false);
  });
  it('treats "A / B" neighborhoods as either area', () => {
    expect(buyerPropertyMatches({city:'הרצליה',neighborhood:'נווה עובד / מרכז'},property)).toBe(true);
    expect(buyerPropertyMatches({city:'הרצליה',neighborhood:'נווה עובד / פיתוח'},property)).toBe(false);
  });
});