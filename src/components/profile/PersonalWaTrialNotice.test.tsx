import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { PersonalWaTrialNotice } from './PersonalWaTrialNotice';
vi.mock('@/hooks/usePersonalWaTrialDays', () => ({ usePersonalWaTrialDays: () => ({ data: 7 }) }));

afterEach(cleanup);

const BENEFITS = [
  'עבודה ישירה מהמספר האישי והמוכר שלך מול לקוחות',
  'יצירה, כתיבה ופרסום מודעות בקבוצות בהתאמה אישית של AI לאופי כל קבוצה',
  'ניטור הודעות בקבוצות לפי מילות מפתח עם מענה אוטומטי או הצפה חכמה אליך',
  'פרסום אוטומטי בסטטוסים וניהול שוטף של קמפיינים',
  'עבודה באוטומט מלא או בחצי אוטומט עם אפשרות לערוך ולאשר כל הודעה לפני שליחה',
  'מענה מהיר וטבעי ללידים ומתעניינים וחיסכון אדיר בזמן',
];

it('states the 59 ILS monthly rate that follows the three free trial days', () => {
  const { container } = render(<PersonalWaTrialNotice />);
  expect(container.textContent).toContain('בתום 7 ימי הניסיון התעריף הוא 59 ש"ח לחודש');
});

it('shows the rate line below the benefit list', () => {
  const { container } = render(<PersonalWaTrialNotice />);
  const list = container.querySelector('ul');
  const rate = container.querySelector('p');
  expect(list).toBeTruthy();
  expect(rate).toBeTruthy();
  expect(list!.compareDocumentPosition(rate!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
});

it('lists exactly the six concise broker benefits, each with a green check icon', () => {
  const { container } = render(<PersonalWaTrialNotice />);
  const items = Array.from(container.querySelectorAll('li'));
  expect(items.map(item => item.textContent)).toEqual(BENEFITS);
  expect(items.every(item => item.querySelector('svg'))).toBe(true);
});

it('renders the benefit text one step larger than the previous small size', () => {
  const { container } = render(<PersonalWaTrialNotice />);
  const items = Array.from(container.querySelectorAll('li'));
  expect(items.every(item => item.className.includes('text-base'))).toBe(true);
});
