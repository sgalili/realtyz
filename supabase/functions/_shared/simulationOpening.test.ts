import { describe, it, expect } from 'vitest';
import { isSimulationOpeningText } from './simulationOpening';
describe('isSimulationOpeningText', () => {
  it('matches the prefilled opening', () => expect(isSimulationOpeningText('היי ריטה, אשמח לקבל הסבר מלא על TORAFF')).toBe(true));
  it('matches the broker invitation opener', () => expect(isSimulationOpeningText('היי, כאן שי. אשמח לשמוע עוד על TORAFF')).toBe(true));
  it('ignores ordinary replies', () => { expect(isSimulationOpeningText('כן')).toBe(false); expect(isSimulationOpeningText('היי ריטה')).toBe(false); });
});
describe('opening phrase variants', () => {
  it('matches "היי כאן <name>, אשמח לקבל פרטים"', () => expect(isSimulationOpeningText('היי כאן דנה, אשמח לקבל פרטים')).toBe(true));
  it('does not match property inquiries to Rita', () => expect(isSimulationOpeningText('היי ריטה, אשמח לקבל פרטים אודות הדירה')).toBe(false));
});
describe('autocorrected brand', () => {
  it('matches the opening when the phone changed TORAFF to a Hebrew word', () => {
    expect(isSimulationOpeningText('היי ריטה, אשמח לקבל הסבר מלא על טוראי')).toBe(true);
    expect(isSimulationOpeningText('היי ריטה, אשמח לקבל הסבר מלא על טורף')).toBe(true);
  });
});
