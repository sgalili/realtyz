export type PersonalWaRepeatSettings = { enabled: boolean; every: number; unit: 'hours' | 'days'; times: number };
export type PersonalWaRepeatEngines = { group: PersonalWaRepeatSettings; status: PersonalWaRepeatSettings };
export const defaultPersonalWaRepeatSettings = (): PersonalWaRepeatSettings => ({ enabled: false, every: 1, unit: 'days', times: 3 });
export const defaultPersonalWaRepeatEngines = (): PersonalWaRepeatEngines => ({ group: defaultPersonalWaRepeatSettings(), status: defaultPersonalWaRepeatSettings() });
export function updatePersonalWaRepeat(engines: PersonalWaRepeatEngines, destination: 'group' | 'status', patch: Partial<PersonalWaRepeatSettings>): PersonalWaRepeatEngines {
  return { ...engines, [destination]: { ...engines[destination], ...patch } };
}