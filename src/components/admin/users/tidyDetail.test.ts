import { describe, expect, it } from 'vitest';
import { tidyDetail } from './UserActivityDialog';

describe('tidyDetail', () => {
  it('shows wallet rows in credits only', () => {
    expect(tidyDetail('credit', 'manual_adjustment · 5.0000000000000000 ₪ · 20 קרדיטים מתנת הצטרפות')).toBe('20 קרדיטים מתנת הצטרפות');
    expect(tidyDetail('credit', 'manual_adjustment · 1.2500000000000000 ₪ · 5 קרדיטי בונוס יומי (מתאפסים כל יום)')).toBe('5 קרדיטי בונוס יומי (מתאפסים כל יום)');
    expect(tidyDetail('credit', 'usage · -2.5 ₪')).toBe('שימוש · 10 קרדיטים');
    expect(tidyDetail('credit', 'manual_adjustment · 1.25 ₪')).toBe('5 קרדיטים');
  });
});

describe('tidyDetail links', () => {
  it('shows a markdown link as its label only', () => {
    expect(tidyDetail('rita_reply', 'הוספתי את איש הקשר.\n[כרטיס הלקוח](/leads/6514e769-76fd-4a98-8938-db356fcbaa29/)')).toBe('הוספתי את איש הקשר.\nכרטיס הלקוח');
  });
});

describe('tidyDetail lead categories', () => {
  it('shows lead categories in Hebrew', () => expect(tidyDetail('lead', 'ליליאן קידר · broker')).toBe('ליליאן קידר · מתווך'));
});
