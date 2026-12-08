import { describe, it, expect } from 'vitest';
import { extractRequirementKeywords, mergeRequirementLines } from './unifiedRequirements';
describe('requirement keywords from history', () => {
  it('extracts wishes from client words', () => { expect(extractRequirementKeywords(['מחפש דירה עם מרפסת וחניה, בלי תמ"א'])).toEqual(['מרפסת', 'חניה', 'ללא תמ״א']); });
  it('skips negated wishes', () => { expect(extractRequirementKeywords(['לא צריך מעלית'])).toEqual([]); });
  it('never removes or duplicates saved lines', () => { expect(mergeRequirementLines(['רחוב ביאליק', 'חניה'], ['חניה', 'מרפסת'])).toEqual(['רחוב ביאליק', 'חניה', 'מרפסת']); });
});
