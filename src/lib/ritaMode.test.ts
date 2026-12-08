import { describe, it, expect } from 'vitest';
import { resolveRitaMode, workspaceRitaMode, leadModePatch, workspaceModePatch } from './ritaMode';
describe('rita mode', () => {
  it('explicit lead mode wins over workspace', () => { expect(resolveRitaMode('semi', true, 'autopilot')).toBe('semi'); });
  it('legacy lead switch off means off', () => { expect(resolveRitaMode(null, false, 'semi')).toBe('off'); });
  it('unset lead follows workspace', () => { expect(resolveRitaMode(null, null, 'semi')).toBe('semi'); });
  it('legacy workspace follows autopilot flag', () => { expect(workspaceRitaMode({ enable_ai_autopilot: true })).toBe('autopilot'); expect(workspaceRitaMode({ rita_mode: 'semi', enable_ai_autopilot: true })).toBe('semi'); });
  it('semi never enables automatic sending', () => { expect(leadModePatch('semi').ai_autopilot).toBe(false); expect(workspaceModePatch('semi').enable_ai_autopilot).toBe(false); });
});
