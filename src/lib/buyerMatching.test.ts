import { describe,expect,it } from 'vitest';
import { buyerPropertyMatches,buyerPropertyScore,normalizeBuyerProperty,rankBuyerProperties } from './buyerMatching';
const property = normalizeBuyerProperty({id:'one',city:'הרצליה',neighborhood:'מרכז',address:'סוקולוב 20',price:2800000,rooms:4.5,sqm:105,property_type:'apartment',deal_type:'sale',attributes:{parking:true,elevator:true,mamad:true},description:'אחסון אופניים בטוח'},'yad2');
describe('ranked automatic buyer matching',() => {
  it('matches core location, budget, type, rooms, size and known requirements together',() => {
    expect(buyerPropertyMatches({city:'הרצליה',neighborhood:'מרכז',budget_max:2850000,property_type:'דירה',rooms:4.5,sqm_min:100,parking:true,mamad:true,requirements:['אחסון אופניים בטוח']},property)).toBe(true);
  });
  it.each([
    [{budget_max:2799999},'budget'],[{city:'רעננה'},'city'],[{neighborhood:'פיתוח'},'known different neighborhood'],
    [{rooms_min:5},'rooms'],[{sqm_min:110},'size'],[{property_type:'house'},'property type'],[{elevator:false},'explicit false'],
  ])('does not silently relax %s (%s)',(criteria,_rule) => { expect(buyerPropertyMatches(criteria,property)).toBe(false); });
  it('keeps sparse optional storage, requirements and entry dates eligible instead of forcing zero results',() => {
    expect(buyerPropertyMatches({storage:true},property)).toBe(true);
    expect(buyerPropertyMatches({requirements:['אחסון סירה']},property)).toBe(true);
    expect(buyerPropertyMatches({move_in_date:'2027-01-01'},property)).toBe(true);
  });
  it('still rejects a missing core price but not an unstructured property type',() => {
    expect(buyerPropertyMatches({budget_max:3000000},{...property,price:null})).toBe(false);
    expect(buyerPropertyMatches({property_type:'apartment'},{...property,property_type:''})).toBe(true);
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
  it('treats slash and comma-separated neighborhoods as alternatives', () => {
    expect(buyerPropertyMatches({city:'הרצליה',neighborhood:'נווה עובד / מרכז'},property)).toBe(true);
    expect(buyerPropertyMatches({city:'הרצליה',neighborhood:'נווה עובד, מרכז'},property)).toBe(true);
    expect(buyerPropertyMatches({city:'הרצליה',neighborhood:'נווה עובד / פיתוח'},property)).toBe(false);
  });
  it('reads availability preserved inside the shared raw pool payload', () => {
    const available = normalizeBuyerProperty({...property,attributes:{},raw:{available_from:'2026-12-01'}},'yad2');
    expect(buyerPropertyScore({move_in_date:'2027-01-01'},available).exact).toBe(true);
  });
  it('ranks exact optional matches before close core matches with sparse metadata', () => {
    const sparse = {...property,id:'sparse',neighborhood:'',address:'',attributes:{}};
    expect(buyerPropertyScore({parking:true,storage:true},sparse).matches).toBe(true);
    expect(rankBuyerProperties({city:'הרצליה',parking:true,storage:true},[sparse,property]).map(row => row.id)).toEqual(['one','sparse']);
  });
});
