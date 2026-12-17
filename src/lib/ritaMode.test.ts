import { describe, it, expect } from 'vitest';
import { resolveRitaMode, workspaceRitaMode, leadModePatch, workspaceModePatch, clientKindRitaMode, clientKindModePatch } from './ritaMode';
describe('rita mode', () => {
  it('explicit lead mode wins over workspace', () => { expect(resolveRitaMode('semi', true, 'autopilot')).toBe('semi'); });
  it('legacy lead switch off means off', () => { expect(resolveRitaMode(null, false, 'semi')).toBe('off'); });
  it('unset lead follows workspace', () => { expect(resolveRitaMode(null, null, 'semi')).toBe('semi'); });
  it('no saved workspace mode defaults to semi', () => { expect(workspaceRitaMode({ enable_ai_autopilot: true })).toBe('semi'); expect(workspaceRitaMode({})).toBe('semi'); expect(workspaceRitaMode({ rita_mode: 'semi', enable_ai_autopilot: true })).toBe('semi'); });
  it('semi never enables automatic sending', () => { expect(leadModePatch('semi').ai_autopilot).toBe(false); expect(workspaceModePatch('semi').enable_ai_autopilot).toBe(false); });
});

describe('client-kind Rita settings stay isolated', () => {
  it('uses the saved buyer mode without changing the seller mode', () => {
    const settings = { rita_mode: 'off' as const, enable_ai_autopilot: false, extra: clientKindModePatch({ extra: {} }, 'buyer', 'semi').extra };
    expect(clientKindRitaMode(settings, 'buyer')).toBe('semi');
    expect(clientKindRitaMode(settings, 'seller')).toBe('off');
  });
  it('all clients follows the original workspace setting', () => {
    expect(clientKindRitaMode({ rita_mode: 'autopilot', enable_ai_autopilot: true, extra: { rita_client_kind_modes: { buyer: 'off' } } }, 'all')).toBe('autopilot');
  });
});

describe('card mode overrides the workspace mode for that card only', () => {
  it('semi on one card while the workspace runs autopilot', () => {
    expect(resolveRitaMode('semi', true, 'autopilot')).toBe('semi');
    expect(resolveRitaMode(null, true, 'autopilot')).toBe('autopilot');
  });
  it('explicit card autopilot works even when the workspace is off', () => {
    expect(resolveRitaMode('autopilot', true, 'off')).toBe('autopilot');
  });
});
