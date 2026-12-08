import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { PersonalWaTrialNotice } from './PersonalWaTrialNotice';

afterEach(cleanup);

it('states the 59 ILS monthly rate that follows the three free trial days', () => {
  const { container } = render(<PersonalWaTrialNotice />);
  expect(container.textContent).toContain('בתום 3 ימי הניסיון חינם התעריף הוא 59 ש"ח לחודש');
});

it('lists the personal WhatsApp benefits for a broker', () => {
  const { container } = render(<PersonalWaTrialNotice />);
  const text = container.textContent ?? '';
  expect(text).toContain('עבודה ישירה מהמספר האישי');
  expect(text).toContain('מענה מהיר וטבעי ללידים');
  expect(text).toContain('ניהול שיח והפצת עדכונים');
  expect(text).toContain('חיסכון בזמן ותיאום מהיר יותר');
});
