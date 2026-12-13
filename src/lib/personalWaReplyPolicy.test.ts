import { describe, expect, it } from 'vitest';
import { defaultPersonalWaReplySettings as defaults, personalWaReplyWindow, personalWaReplySchema, personalWaEffectiveReplyMode, personalWaReplySettingsChanged } from './personalWaReplyPolicy';

describe('personal reply permissions', () => {
  it('does not offer saving unchanged values or equivalent daily hours', () => {
    expect(personalWaReplySettingsChanged(defaults, { ...defaults })).toBe(false);
    expect(personalWaReplySettingsChanged(defaults, { ...defaults, dailyHours: defaults.days.map(day => ({ day, start: '09:00', end: '20:00' })) })).toBe(false);
  });
  it('offers saving actual changes and hides it after reverting', () => {
    expect(personalWaReplySettingsChanged(defaults, { ...defaults, identity: 'self' })).toBe(true);
    expect(personalWaReplySettingsChanged(defaults, { ...defaults, mode: 'notify' })).toBe(true);
    expect(personalWaReplySettingsChanged(defaults, { ...defaults, start: '10:00' })).toBe(true);
    expect(personalWaReplySettingsChanged(defaults, { ...defaults, days: [0] })).toBe(true);
    expect(personalWaReplySettingsChanged(defaults, defaults)).toBe(false);
  });
  it('enforces independent Sunday and Monday windows', () => {
    const settings = personalWaReplySchema.parse({ ...defaults, days: [0, 1], dailyHours: [{ day: 0, start: '10:00', end: '12:00' }, { day: 1, start: '15:00', end: '18:00' }] });
    expect(personalWaReplyWindow(settings, new Date('2026-12-06T08:00:00Z'))).toBe(true);
    expect(personalWaReplyWindow(settings, new Date('2026-12-07T08:00:00Z'))).toBe(false);
    expect(personalWaReplyWindow(settings, new Date('2026-12-07T13:00:00Z'))).toBe(true);
    expect(personalWaReplyWindow(settings, new Date('2026-12-07T16:00:00Z'))).toBe(false);
  });
  it('rejects missing, duplicate and inverted daily windows', () => {
    expect(personalWaReplySchema.safeParse({ ...defaults, dailyHours: [] }).success).toBe(false);
    expect(personalWaReplySchema.safeParse({ ...defaults, days: [0, 1], dailyHours: [{ day: 0, start: '10:00', end: '12:00' }, { day: 0, start: '10:00', end: '12:00' }] }).success).toBe(false);
    expect(personalWaReplySchema.safeParse({ ...defaults, days: [0], dailyHours: [{ day: 0, start: '20:00', end: '09:00' }] }).success).toBe(false);
  });
  it('allows only selected days using Israel time', () => {
    const settings = { ...defaults, days: [0] };
    expect(personalWaReplyWindow(settings, new Date('2026-12-06T08:00:00Z'))).toBe(true);
    expect(personalWaReplyWindow(settings, new Date('2026-12-07T08:00:00Z'))).toBe(false);
  });
  it('allows the start and excludes the end of activity hours', () => {
    expect(personalWaReplyWindow(defaults, new Date('2026-12-06T07:00:00Z'))).toBe(true);
    expect(personalWaReplyWindow(defaults, new Date('2026-12-06T18:00:00Z'))).toBe(false);
  });
  it('uses Israel daylight saving time', () => {
    expect(personalWaReplyWindow(defaults, new Date('2026-07-05T06:00:00Z'))).toBe(true);
    expect(personalWaReplyWindow(defaults, new Date('2026-07-05T05:59:00Z'))).toBe(false);
  });
  it('requires at least one day and valid increasing hours', () => {
    expect(personalWaReplySchema.safeParse({ ...defaults, days: [] }).success).toBe(false);
    expect(personalWaReplySchema.safeParse({ ...defaults, start: '20:00', end: '09:00' }).success).toBe(false);
  });
  it('missing permissions never enable automatic replies', () => expect(personalWaEffectiveReplyMode(null, 'autopilot')).toBe('manual'));
  it('notification mode never replies', () => expect(personalWaEffectiveReplyMode({ ...defaults, mode: 'notify' }, 'autopilot')).toBe('manual'));
  it('semi automatic mode never upgrades to automatic replies', () => expect(personalWaEffectiveReplyMode({ ...defaults, mode: 'copilot' }, 'autopilot')).toBe('copilot'));
  it('automatic settings never upgrade an unapproved conversation', () => expect(personalWaEffectiveReplyMode({ ...defaults, mode: 'autopilot' }, 'manual')).toBe('manual'));
});