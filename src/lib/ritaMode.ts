/** Rita's three operating modes, shared by every chat, campaign, inquiry and group toggle. */
export type RitaMode = 'off' | 'autopilot' | 'semi';
export const RITA_MODES: RitaMode[] = ['off', 'semi', 'autopilot'];
export const RITA_MODE_LABEL: Record<RitaMode, string> = { off: 'כבוי', autopilot: 'טייס אוטומטי', semi: 'חצי אוטומט' };
export const RITA_MODE_HINT: Record<RitaMode, string> = {
  off: 'ריטה לא עונה. המענה ידני.',
  autopilot: 'ריטה עונה ושולחת בעצמה.',
  semi: 'ריטה מכינה תשובה, ואתה מאשר לפני שליחה.',
};

/** Effective mode: an explicit per-lead mode wins; otherwise the legacy per-lead switch plus the workspace mode. */
export function resolveRitaMode(leadMode: string | null | undefined, leadAutopilot: boolean | null | undefined, workspaceMode: RitaMode): RitaMode {
  if (leadMode === 'off' || leadMode === 'autopilot' || leadMode === 'semi') return leadMode;
  if (leadAutopilot === false) return 'off';
  return workspaceMode;
}

/** Workspace mode from saved settings; legacy rows without rita_mode follow enable_ai_autopilot. */
export function workspaceRitaMode(settings: { rita_mode?: string | null; enable_ai_autopilot?: boolean | null }): RitaMode {
  const m = settings.rita_mode;
  if (m === 'off' || m === 'autopilot' || m === 'semi') return m;
  return settings.enable_ai_autopilot ? 'autopilot' : 'off';
}

/** Columns to save for a mode; semi keeps automatic sending (ai_autopilot / enable_ai_autopilot) off. */
export function leadModePatch(mode: RitaMode) { return { rita_mode: mode, ai_autopilot: mode === 'autopilot' }; }
export function workspaceModePatch(mode: RitaMode) { return { rita_mode: mode, enable_ai_autopilot: mode === 'autopilot' }; }
