export const TIMELINE_PANEL_DEFAULT_HEIGHT = 176; // One heading line and two detail lines beside the activity date.
export const TIMELINE_PANEL_MIN_HEIGHT = 144;
export const TIMELINE_PANEL_MAX_HEIGHT = 720;
export const TIMELINE_PANEL_COLLAPSE_BELOW = 120;

export function timelinePanelHeightFromDrag(startHeight: number, deltaY: number) {
  return Math.round(Math.min(TIMELINE_PANEL_MAX_HEIGHT, Math.max(0, startHeight + deltaY)));
}

export function shouldCollapseTimelinePanel(height: number) {
  return height < TIMELINE_PANEL_COLLAPSE_BELOW;
}

export function normalizeTimelinePanelHeight(value: number) {
  if (!Number.isFinite(value)) return TIMELINE_PANEL_DEFAULT_HEIGHT;
  return Math.round(Math.min(TIMELINE_PANEL_MAX_HEIGHT, Math.max(TIMELINE_PANEL_MIN_HEIGHT, value)));
}

export function timelinePanelStorageKey(userId: string | null | undefined, workspaceOwnerId: string | null | undefined) {
  return `client-timeline-height:v2:${userId ?? 'anonymous'}:${workspaceOwnerId ?? userId ?? 'none'}`;
}
