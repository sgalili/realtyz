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
  it('hides land and purchase rights unless the client asked for land',() => {
    const land = {...property,property_type:"קב' רכישה/ זכות לנכס",price:653200,attributes:{}};
    expect(buyerPropertyScore({city:'הרצליה',rooms_min:4,rooms_max:5},land).eligible).toBe(false);
    expect(buyerPropertyScore({city:'הרצליה',property_type:'מגרש'},{...land,property_type:'מגרש'}).eligible).toBe(true);
  });
  it('a requested safe room hides listings with only a shelter, and flags ones that do not say',() => {
    const shelterOnly = {...property,attributes:{parking:true},description:'מקלט במרחק 27 מ׳'};
    expect(buyerPropertyScore({mamad:true},shelterOnly).eligible).toBe(false);
    expect(buyerPropertyScore({mamad:true},{...shelterOnly,description:'דירה עם ממ"ד'}).eligible).toBe(true);
    expect(buyerPropertyScore({mamad:true},property).eligible).toBe(true);
    const silent = {...property,attributes:{parking:true},description:'דירה מרווחת'};
    expect(buyerPropertyScore({mamad:true},silent).eligible).toBe(true);
    expect(buyerPropertyScore({mamad:true},silent).mismatches).toContain('ממ״ד לא צוין, כדאי לברר');
    expect(buyerPropertyScore({mamad:true},{...silent,description:'אין ממ"ד'}).eligible).toBe(false);
  });
  it('a price under the requested range is not shown',() => {
    expect(buyerPropertyScore({budget_min:2000000,budget_max:3000000},{...property,price:653200}).eligible).toBe(false);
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
  it('keeps a similar result with an unknown or soft gap, but drops a listing without the required parking, like Yad2', () => {
    const similar = {...property,id:'similar',price:2_900_000,attributes:{floor:7}};
    const [ranked] = rankBuyerProperties({city:'הרצליה',deal_type:'sale',budget_max:3_000_000,parking:true,floor_max:4},[similar]);
    expect(ranked?.id).toBe('similar');
    expect(ranked?.match_exact).toBe(false);
    expect(ranked?.match_mismatches).toEqual(expect.arrayContaining(['חניה לא צוינה בנכס','קומה 7 במקום מקסימום 4']));
    expect(rankBuyerProperties({city:'הרצליה',deal_type:'sale',parking:true},[{...property,attributes:{parking:false}}])).toEqual([]);
  });
  it('drops another neighborhood of the same city when one was requested', () => {
    const center = {...property,id:'center',neighborhood:'מרכז העיר'}, galil = {...property,id:'galil',neighborhood:'גליל ים'};
    expect(rankBuyerProperties({city:'הרצליה',deal_type:'sale',requirements:['מרכז הרצליה']},[center,galil]).map(p => p.id)).toEqual(['center']);
  });
  it('explains an explicit TAMA conflict instead of returning zero relevant results', () => {
    const tama = {...property,id:'tama',description:'דירה לאחר תמ״א 38'};
    const [ranked] = rankBuyerProperties({city:'הרצליה',deal_type:'sale',requirements:['לא תמ״א']},[tama]);
    expect(ranked?.match_mismatches).toContain('הנכס כולל תמ״א בניגוד לדרישה');
  });
  it('never presents another city or deal type as a similar result', () => {
    expect(rankBuyerProperties({city:'הרצליה',deal_type:'sale'},[{...property,city:'רעננה'},{...property,deal_type:'rent'}])).toEqual([]);
  });
  it('never presents a ten-million-shekel property to a buyer capped at 3.5 million', () => {
    expect(rankBuyerProperties({city:'הרצליה',deal_type:'sale',budget_max:3_500_000},[{...property,price:10_000_000}])).toEqual([]);
  });
  it('never presents a rental to a buyer even when its price is inside the budget', () => {
    expect(rankBuyerProperties({city:'הרצליה',deal_type:'sale',budget_max:3_500_000},[{...property,deal_type:'rent',price:3_000_000}])).toEqual([]);
  });
});

import { strictPropertyMatch, missingCriticalCriteria } from './buyerMatching';
describe('exact client matching', () => {
  const base = { id:'1',source:'yad2',title:'',address:'הנעורים 3',city:'הרצליה',neighborhood:'',price:3_000_000,rooms:4,sqm:100,property_type:'דירה',deal_type:'sale',photos:[],url:null,attributes:{},description:'',last_seen_at:null };
  it('rejects a property over budget', () => {
    expect(strictPropertyMatch({ city:'הרצליה',deal_type:'sale',budget_max:2_500_000 }, base).matches).toBe(false);
  });
  it('rejects a requested neighborhood the property does not state', () => {
    expect(strictPropertyMatch({ city:'הרצליה',deal_type:'sale',budget_max:3_500_000,neighborhood:'נוף ים' }, base).matches).toBe(false);
  });
  it('accepts an exact match and explains why', () => {
    const r = strictPropertyMatch({ city:'הרצליה',deal_type:'sale',budget_max:3_500_000 }, base);
    expect(r.matches).toBe(true);
    expect(r.reasons.some(x => x.includes('הרצליה'))).toBe(true);
  });
  it('names missing critical client data', () => {
    expect(missingCriticalCriteria({ deal_type:'sale' })).toEqual(['עיר או אזור','תקציב']);
  });
});
