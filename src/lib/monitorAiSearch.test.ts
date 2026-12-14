import { describe, expect, it } from 'vitest';
import { cleanTerms, freeQueryCandidates, isFreeQuery, splitQueries } from './monitorAiSearch';

describe('free AI search in monitoring', () => {
  it('treats three words or more as a free query', () => {
    expect(isFreeQuery('מסיבות טבע שהתקיימו בשבוע האחרון')).toBe(true);
    expect(isFreeQuery('מסיבת טבע')).toBe(false);
    expect(splitQueries(['דירה', 'מחפש דירה בתל אביב'])).toEqual({ plain: ['דירה'], free: ['מחפש דירה בתל אביב'] });
  });
  it('keeps short unique terms only', () => {
    expect(cleanTerms(['מסיבת טבע', 'מסיבת טבע', 'רייב', 'משפט ארוך מדי בשביל מונח', 5])).toEqual(['מסיבת טבע', 'רייב']);
  });
  it('finds candidates by the derived terms, not the whole sentence', () => {
    const terms = { 'מסיבות טבע שהתקיימו בשבוע האחרון': ['מסיבת טבע', 'רייב'] };
    expect(freeQueryCandidates('היה רייב מטורף בשישי', Object.keys(terms), terms)).toEqual(Object.keys(terms));
    expect(freeQueryCandidates('מחפש דירה', Object.keys(terms), terms)).toEqual([]);
  });
});
