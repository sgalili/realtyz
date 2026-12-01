import { describe, it, expect } from 'vitest';
import { isSimulationOpeningText } from './simulationOpening';
describe('isSimulationOpeningText', () => {
  it('matches the prefilled opening', () => expect(isSimulationOpeningText('היי ריטה, אשמח לקבל הסבר מלא על TORAFF')).toBe(true));
  it('matches the broker invitation opener', () => expect(isSimulationOpeningText('היי, כאן שי. אשמח לשמוע עוד על TORAFF')).toBe(true));
  it('ignores ordinary replies', () => { expect(isSimulationOpeningText('כן')).toBe(false); expect(isSimulationOpeningText('היי ריטה')).toBe(false); });
});
