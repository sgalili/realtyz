import { describe, expect, it } from 'vitest';
import { nameVariants, searchTokens, tokenScore } from '../../supabase/functions/_shared/fuzzyName';

describe('Rita forgiving contact search', () => {
  it('matches spelling variants of Hebrew names', () => {
    expect(tokenScore('נועה עמנואל אזרד', searchTokens('נועה אמנואל'))).toBe(2);
    expect(tokenScore('יהודה וויטמן', searchTokens('יהודה ויטמן'))).toBe(2);
    expect(tokenScore('דני כהן', searchTokens('נועה אמנואל'))).toBe(0);
  });
  it('drops PostgREST control characters', () => {
    expect(searchTokens('נועה, (עמנואל)%')).toEqual(['נועה', 'עמנואל']);
    expect(nameVariants('א')).toEqual([]);
  });
});
