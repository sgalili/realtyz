import { describe, expect, it } from 'vitest';
import { parseUnifiedRequirements, requirementsToText } from './unifiedRequirements';
import { buildYad2AiQuery } from './yad2AiQuery';
import { buyerPropertyScore, normalizeBuyerProperty } from './buyerMatching';

describe('unified buyer requirements', () => {
  it('keeps each edited line as an independent saved requirement', () => {
    const parsed = parseUnifiedRequirements('  רחוב ביאליק  \nבניין לבן\n\nבניין לבן\nללא תמ״א');
    expect(parsed).toEqual(['רחוב ביאליק', 'בניין לבן', 'ללא תמ״א']);
    expect(requirementsToText(parsed)).toBe('רחוב ביאליק\nבניין לבן\nללא תמ״א');
  });

  it('passes every unified requirement to the Yad2 free-text AI query', () => {
    const requirements = parseUnifiedRequirements('רחוב ביאליק\nבניין לבן\nללא תמ״א');
    const query = buildYad2AiQuery({ city:'הרצליה', deal_type:'sale', requirements });
    expect(query).toContain('רחוב ביאליק');
    expect(query).toContain('בניין לבן');
    expect(query).toContain('ללא תמ״א');
  });

  it('scores every unified requirement against internal property facts', () => {
    const property = normalizeBuyerProperty({ id:'internal', city:'הרצליה', deal_type:'sale', address:'ביאליק 12', description:'בניין לבן ללא תמ״א' }, 'crm');
    const requirements = parseUnifiedRequirements('ביאליק\nבניין לבן');
    expect(buyerPropertyScore({ requirements }, property).mismatches).toEqual([]);
    expect(buyerPropertyScore({ requirements:[...requirements, 'מרפסת'] }, property).mismatches).toContain('לא נמצא אזכור לדרישה: מרפסת');
  });
});
