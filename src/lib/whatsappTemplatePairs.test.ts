import { describe, expect, it } from 'vitest';
import { parseTemplateGenderPair } from './whatsappTemplatePairs';

describe('custom WhatsApp gender pairs', () => {
  it('requires both complete masculine and feminine versions', () => {
    expect(parseTemplateGenderPair({ male: 'שלום, רציתי לעדכן על נכס חדש שמתאים לחיפוש שלך', female: 'שלום, רציתי לעדכן על נכס חדש שמתאים לחיפוש שלך' })).toEqual({ male: 'שלום, רציתי לעדכן על נכס חדש שמתאים לחיפוש שלך', female: 'שלום, רציתי לעדכן על נכס חדש שמתאים לחיפוש שלך' });
    expect(() => parseTemplateGenderPair({ male: 'שלום, רציתי לעדכן על נכס חדש שמתאים לחיפוש שלך' })).toThrow();
  });
  it('rejects unsupported Meta variables in either version', () => {
    expect(() => parseTemplateGenderPair({ male: 'שלום, רציתי לעדכן על נכס חדש שמתאים לחיפוש שלך', female: 'שלום {{name}}, רציתי לעדכן על נכס חדש שמתאים לחיפוש שלך' })).toThrow('ללא משתנים');
  });
});
