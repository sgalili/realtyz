import { z } from 'zod';

const nullableNumber = z.number().nonnegative().nullable();
export const propertySearchInterpretation = z.object({
  city:z.string().nullable(), neighborhood:z.string().nullable(), street:z.string().nullable(),
  property_type:z.string().nullable(), deal_type:z.enum(['sale','rent']).nullable(),
  budget_min:nullableNumber, budget_max:nullableNumber, rooms_min:nullableNumber, rooms_max:nullableNumber,
  sqm_min:nullableNumber, sqm_max:nullableNumber,
  parking:z.boolean().nullable(), elevator:z.boolean().nullable(), balcony:z.boolean().nullable(),
  mamad:z.boolean().nullable(), storage:z.boolean().nullable(), bicycle_storage:z.boolean().nullable(),
  pets:z.boolean().nullable(), accessibility:z.boolean().nullable(), furnished:z.boolean().nullable(),
  view_type:z.string().nullable(), move_in_date:z.string().nullable(),
  proximity:z.array(z.string()), requirements:z.array(z.string()), keywords:z.string(),
}).strict().refine(v => v.budget_min == null || v.budget_max == null || v.budget_min <= v.budget_max);
export const PROPERTY_SEARCH_JSON_SCHEMA = {
  type:'object', additionalProperties:false,
  properties:Object.fromEntries([
    ...['city','neighborhood','street','property_type','view_type','move_in_date'].map(k => [k,{type:['string','null']}]),
    ['deal_type',{type:['string','null'],enum:['sale','rent',null]}],
    ...['budget_min','budget_max','rooms_min','rooms_max','sqm_min','sqm_max'].map(k => [k,{type:['number','null']}]),
    ...['parking','elevator','balcony','mamad','storage','bicycle_storage','pets','accessibility','furnished'].map(k => [k,{type:['boolean','null']}]),
    ['proximity',{type:'array',items:{type:'string'}}], ['requirements',{type:'array',items:{type:'string'}}], ['keywords',{type:'string'}],
  ]),
  required:['city','neighborhood','street','property_type','deal_type','budget_min','budget_max','rooms_min','rooms_max','sqm_min','sqm_max','parking','elevator','balcony','mamad','storage','bicycle_storage','pets','accessibility','furnished','view_type','move_in_date','proximity','requirements','keywords'],
};
export function searchCriteriaFromInterpretation(input:unknown) {
  const parsed = propertySearchInterpretation.parse(input);
  return Object.fromEntries(Object.entries(parsed).filter(([,v]) => v !== null && v !== '' && (!Array.isArray(v) || v.length)));
}