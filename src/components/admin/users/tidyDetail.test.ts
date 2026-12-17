import { describe, expect, it } from 'vitest';
import { tidyDetail } from './UserActivityDialog';

describe('tidyDetail', () => {
  it('keeps at most two digits without trailing zeros and names wallet types', () => {
    expect(tidyDetail('credit', 'manual_adjustment · 5.0000000000000000 ₪ · 20 קרדיטים')).toBe('עדכון יתרה · 5 ₪ · 20 קרדיטים');
    expect(tidyDetail('credit', 'manual_adjustment · 1.2500000000000000 ₪')).toBe('עדכון יתרה · 1.25 ₪');
    expect(tidyDetail('credit', 'x · 1.5000 ₪')).toBe('x · 1.5 ₪');
  });
});
