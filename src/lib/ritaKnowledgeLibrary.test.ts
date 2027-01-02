import { describe, expect, it } from 'vitest';
import { ritaKnowledgeBlock, ritaKnowledgeSpoken, ritaQuickCalculation, ritaRelevantGuides } from '../../supabase/functions/_shared/ritaKnowledgeLibrary';
import { GUIDES } from '../../supabase/functions/_shared/knowledge/guides';

describe('Rita knowledge library', () => {
  it('finds the matching article', () => {
    expect(ritaRelevantGuides('לקוח אומר שהעמלה גבוהה מדי')[0]?.slug).toBe('commission-objection-handling');
    expect(ritaRelevantGuides('איך משיגים בלעדיות ממוכר')[0]?.slug).toBe('get-exclusivity-from-sellers');
    expect(ritaRelevantGuides('מה זה נסח טאבו')[0]?.slug).toBe('how-to-read-tabu-extract');
  });
  it('stays quiet on small talk', () => {
    expect(ritaRelevantGuides('בוקר טוב ריטה')).toEqual([]);
  });
  it('computes purchase tax with the site calculator', () => {
    expect(ritaQuickCalculation('כמה מס רכישה על 3 מיליון')).toContain('מס רכישה לדירה יחידה');
  });
  it('gives a broker the index with links, and a lead no TORAFF links', () => {
    const broker = ritaKnowledgeBlock('broker', 'איך משיגים בלעדיות');
    expect(broker).toContain('/guides/get-exclusivity-from-sellers');
    expect(broker.split('/guides/').length).toBeGreaterThan(GUIDES.length);
    expect(ritaKnowledgeBlock('lead', 'איך משיגים בלעדיות')).not.toContain('toraff.co.il');
    expect(ritaKnowledgeSpoken()).not.toMatch(/https?:/);
  });
});
