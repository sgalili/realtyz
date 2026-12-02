import { expect,it } from 'vitest';
import { searchCriteriaFromInterpretation } from './propertySearchInterpretation';
const empty = {city:null,neighborhood:null,street:null,property_type:null,deal_type:null,budget_min:null,budget_max:null,rooms_min:null,rooms_max:null,sqm_min:null,sqm_max:null,parking:null,elevator:null,balcony:null,mamad:null,storage:null,bicycle_storage:null,pets:null,accessibility:null,furnished:null,view_type:null,move_in_date:null,proximity:[],requirements:[],keywords:''};
it('retains exact Hebrew-search range, 4.5+ rooms, 105+ size and multiple proximity constraints',() => {
  expect(searchCriteriaFromInterpretation({...empty,city:'הרצליה',budget_min:2500000,budget_max:4000000,rooms_min:4.5,sqm_min:105,parking:true,mamad:true,proximity:['גן ילדים','תחנת רכבת']})).toEqual({city:'הרצליה',budget_min:2500000,budget_max:4000000,rooms_min:4.5,sqm_min:105,parking:true,mamad:true,proximity:['גן ילדים','תחנת רכבת']});
});
it('never invents missing facts or drops explicit negative requirements',() => {
  expect(searchCriteriaFromInterpretation({...empty,pets:false})).toEqual({pets:false});
  expect(() => searchCriteriaFromInterpretation({...empty,budget_min:4000000,budget_max:2500000})).toThrow();
});