import { describe,expect,it } from 'vitest';
import { mapClientCardFields } from '../../supabase/functions/_shared/clientCardFields';
import { CRM_TOOL_DEFS,toolCallsToActions } from '../../supabase/functions/_shared/crmTools';
import { isClientCardWriteTurn } from '../../supabase/functions/_shared/clientWriteIntent';
describe('Rita client card population',() => {
  it.each(['עדכני את כרטיס הקונה בדיקת התאמת קונה טלפון 0500000099, דירה עם חניה','פתח לי כרטיס לקוח קונה דנה כהן','תוסיפי רוכש עם תקציב 2850000'])('routes buyer-card write intent to native actions before matching: %s',text => {
    expect(isClientCardWriteTurn(text)).toBe(true);
  });
  it('keeps ordinary property searches separate from card writes',() => {
    expect(isClientCardWriteTurn('חפשי נכסים עבור הקונה בהרצליה')).toBe(false);
  });
  it('maps all supplied buyer criteria and preserves the exact budget and nonstandard detail',() => {
    const card = mapClientCardFields({ full_name:'דנה כהן',city:'הרצליה',neighborhood:'מרכז',address:'סוקולוב',lead_kind:'קונה',property_type:'דירה',budget_max:2850000,rooms:4.5,sqm:105,financing:'mortgage',move_in_date:'2027-01-01',source:'whatsapp',requirements:['אחסון אופניים בטוח'],preferences:{ parking:true,elevator:false },notes:'קרוב לבית הספר',bicycle_storage:'נעול',raw_details:'כל פרטי הבקשה' });
    expect(card['city']).toBe('הרצליה'); expect(card['address']).toBe('סוקולוב'); expect(card['neighborhood']).toBe('מרכז'); expect(card['deal_type']).toBe('sale');
    const prefs = card['preferences'] as Record<string,unknown>;
    expect(prefs).toMatchObject({lead_kind:'buyer',property_type:'apartment',budget_max:2850000,rooms:4.5,sqm:105,financing:'mortgage',move_in_date:'2027-01-01',lead_source:'whatsapp',requirements:['אחסון אופניים בטוח'],parking:true,elevator:false,raw_details:'כל פרטי הבקשה'});
    expect((prefs['extra_fields'] as Record<string,unknown>)['bicycle_storage']).toBe('נעול');
    expect(card['notes']).toContain('קרוב לבית הספר'); expect(card['notes']).toContain('נעול');
  });
  it('preserves previously saved preferences, notes and female gender when a male update is supplied',() => {
    const card = mapClientCardFields({budget_max:3000000,notes:'כניסה מיידית',gender:'male'}, {preferences:{rooms:4,parking:true},notes:'אחסון אופניים חובה',gender:'female'});
    expect(card['preferences']).toMatchObject({rooms:4,parking:true,budget_max:3000000});
    expect(card['notes']).toBe('אחסון אופניים חובה\nכניסה מיידית'); expect(card).not.toHaveProperty('gender');
  });
  it.each(['male','female'])('accepts explicitly supplied %s gender only when no gender is saved',gender => {
    expect(mapClientCardFields({gender})['gender']).toBe(gender);
  });
  it('never overwrites a verified value with null or accepts tenant identifiers',() => {
    const card = mapClientCardFields({city:null,gender:null,workspace_owner_id:'other',assigned_to:'other',budget_max:null},{preferences:{budget_max:2500000},gender:'male'});
    expect(card).not.toHaveProperty('city'); expect(card).not.toHaveProperty('workspace_owner_id'); expect(card).not.toHaveProperty('assigned_to'); expect(card['preferences']).toMatchObject({budget_max:2500000});
  });
  it('maps a rental budget to the rental field and never turns a renter into a buyer',() => {
    expect(mapClientCardFields({lead_kind:'שוכר',budget_max:7500})['preferences']).toMatchObject({lead_kind:'renter',listing_type:'rent',monthly_rent_max:7500});
  });
  it('native function calls retain all structured details instead of stripping them',() => {
    const tool = CRM_TOOL_DEFS.find(t => t.function.name === 'create_contact');
    const properties = tool?.function.parameters['properties'] as Record<string,unknown>;
    for (const key of ['neighborhood','address','lead_kind','property_type','budget_max','rooms','sqm','preferences','extra_details','raw_details']) expect(properties).toHaveProperty(key);
    const args = {full_name:'דנה כהן',phone:'0500000099',budget_max:2850000,rooms:4.5,preferences:{mamad:true}};
    expect(toolCallsToActions([{function:{name:'create_contact',arguments:JSON.stringify(args)}}])[0]).toEqual({...args,kind:'create_contact'});
  });
});