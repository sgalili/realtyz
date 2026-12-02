import { describe, expect, it } from 'vitest';
import { guessGenderFromHebrewName, resolveLeadGender } from './hebrewGender';

describe('explicit Hebrew gender resolution', () => {
  it('never infers gender from a name', () => {
    expect(guessGenderFromHebrewName('נועם ירושלמי')).toBeNull();
    expect(guessGenderFromHebrewName('אורנה קרמונה')).toBeNull();
  });
  it('an explicit stored gender always wins', () => {
    expect(resolveLeadGender({ gender: 'female', full_name: 'אורן קרמונה' })).toBe('female');
  });
  it('uses legacy saved gender when the profile field is empty and otherwise defaults to male', () => {
    expect(resolveLeadGender({preferences:{gender:'female'}})).toBe('female');
    expect(resolveLeadGender({full_name:'שרה כהן'})).toBe('male');
    expect(resolveLeadGender({gender:'male',preferences:{gender:'female'}})).toBe('male');
  });
});
