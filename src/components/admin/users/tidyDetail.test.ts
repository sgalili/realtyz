import { describe, expect, it } from 'vitest';
import { tidyDetail } from './UserActivityDialog';

describe('tidyDetail', () => {
  it('keeps at most two digits without trailing zeros and names wallet types', () => {
    expect(tidyDetail('credit', 'manual_adjustment · 5.0000000000000000 ₪ · 20 קרדיטים')).toBe('עדכון יתרה · 5 ₪ · 20 קרדיטים');
    expect(tidyDetail('credit', 'manual_adjustment · 1.2500000000000000 ₪')).toBe('עדכון יתרה · 1.25 ₪');
    expect(tidyDetail('credit', 'x · 1.5000 ₪')).toBe('x · 1.5 ₪');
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
