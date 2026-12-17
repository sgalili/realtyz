/** Rita's three operating modes, shared by every chat, campaign, inquiry and group toggle. */
export type RitaMode = 'off' | 'autopilot' | 'semi';
export const RITA_MODES: RitaMode[] = ['off', 'semi', 'autopilot'];
export const RITA_MODE_LABEL: Record<RitaMode, string> = { off: 'התראה בלבד', autopilot: 'אוטומטי', semi: 'חצי אוטומט' };
export const RITA_MODE_HINT: Record<RitaMode, string> = {
  off: 'ריטה לא עובדת והמענה ידני בלבד',
  autopilot: 'ריטה מזהה פניות ועונה אוטומטית',
  semi: 'ריטה מכינה תגובה ואתה מאשר',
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
  // No saved choice: semi automatic is the default for everyone (Rita drafts, the user approves).
  return 'semi';
}

/** Columns to save for a mode; semi keeps automatic sending (ai_autopilot / enable_ai_autopilot) off. */
export function leadModePatch(mode: RitaMode) { return { rita_mode: mode, ai_autopilot: mode === 'autopilot' }; }
export function workspaceModePatch(mode: RitaMode) { return { rita_mode: mode, enable_ai_autopilot: mode === 'autopilot' }; }

export type RitaClientKindScope = 'all' | 'buyer' | 'seller' | 'landlord' | 'renter';
export function clientKindRitaMode(settings: { rita_mode?: string | null; enable_ai_autopilot?: boolean | null; extra?: Record<string, unknown> }, scope: RitaClientKindScope): RitaMode {
  if (scope === 'all') return workspaceRitaMode(settings);
  const root = settings.extra?.['rita_client_kind_modes'];
  const value = root && typeof root === 'object' && !Array.isArray(root) ? (root as Record<string, unknown>)[scope] : null;
  return value === 'off' || value === 'semi' || value === 'autopilot' ? value : workspaceRitaMode(settings);
}
export function clientKindModePatch(settings: { extra?: Record<string, unknown> }, scope: Exclude<RitaClientKindScope, 'all'>, mode: RitaMode) {
  const existing = settings.extra?.['rita_client_kind_modes'];
  const root = existing && typeof existing === 'object' && !Array.isArray(existing) ? existing as Record<string, unknown> : {};
  return { extra: { ...settings.extra, rita_client_kind_modes: { ...root, [scope]: mode } } };
}
export function scopedRitaModeValue(value: unknown): RitaMode | null {
  return value === 'off' || value === 'semi' || value === 'autopilot' ? value : null;
}
