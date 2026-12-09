import { describe, expect, it } from 'vitest';
import { defaultPersonalWaRepeatEngines, updatePersonalWaRepeat } from './personalWaRepeatSettings';
describe('independent group and story repeat processes', () => {
  it('changing group frequency and activation never changes story', () => {
    const engines = updatePersonalWaRepeat(defaultPersonalWaRepeatEngines(), 'group', { enabled: true, every: 2, times: 5 });
    expect(engines.group).toEqual({ enabled: true, every: 2, times: 5, unit: 'days' });
    expect(engines.status).toEqual({ enabled: false, every: 1, times: 3, unit: 'days' });
  });
  it('changing story hours never changes groups', () => {
    const engines = updatePersonalWaRepeat(defaultPersonalWaRepeatEngines(), 'status', { enabled: true, every: 6, unit: 'hours' });
    expect(engines.status.every).toBe(6); expect(engines.status.unit).toBe('hours');
    expect(engines.group).toEqual({ enabled: false, every: 1, times: 3, unit: 'days' });
  });
});