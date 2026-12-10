import { expect, it } from 'vitest';
import { confirmedPersonalWaChoice, personalWaEstimatedCredits, personalWaSummaryVisible } from './personalWaApproval';

it('shows the sending summary only at the fourth stage', () => {
  expect([0, 1, 2, 3].map(personalWaSummaryVisible)).toEqual([false, false, false, true]);
});

it('changes immediate or queued delivery only after confirmation', () => {
  expect(confirmedPersonalWaChoice(false, true, false)).toBe(false);
  expect(confirmedPersonalWaChoice(false, true, true)).toBe(true);
  expect(confirmedPersonalWaChoice(true, false, true)).toBe(false);
});

it('keeps personal WhatsApp sending at zero credits per message', () => {
  expect(personalWaEstimatedCredits(12)).toBe(0);
});
