import { describe, it, expect } from 'vitest';
import { splitTagInput } from '@/components/leads/RequirementTagsInput';
describe('splitTagInput', () => {
  it('comma creates a tag', () => expect(splitTagInput('דירה חדשה,')).toEqual({ tags: ['דירה חדשה'], rest: '' }));
  it('period creates a tag and keeps the rest', () => expect(splitTagInput('מרפסת.חני')).toEqual({ tags: ['מרפסת'], rest: 'חני' }));
  it('no separator keeps typing', () => expect(splitTagInput('מעלית')).toEqual({ tags: [], rest: 'מעלית' }));
});
