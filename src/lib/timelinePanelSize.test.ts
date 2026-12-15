import { describe, expect, it } from 'vitest';
import {
  normalizeTimelinePanelHeight,
  shouldCollapseTimelinePanel,
  TIMELINE_PANEL_DEFAULT_HEIGHT,
  timelinePanelHeightFromDrag,
  timelinePanelStorageKey,
} from './timelinePanelSize';

describe('client timeline panel sizing', () => {
  it('changes height in real time in both drag directions without exceeding the bounds', () => {
    expect(timelinePanelHeightFromDrag(360, 90)).toBe(450);
    expect(timelinePanelHeightFromDrag(360, -60)).toBe(300);
    expect(timelinePanelHeightFromDrag(360, 1000)).toBe(720);
    expect(timelinePanelHeightFromDrag(360, -1000)).toBe(0);
  });

  it('collapses fully below the threshold and preserves a usable minimum otherwise', () => {
    expect(shouldCollapseTimelinePanel(89)).toBe(true);
    expect(shouldCollapseTimelinePanel(90)).toBe(false);
    expect(TIMELINE_PANEL_DEFAULT_HEIGHT).toBe(124);
    expect(normalizeTimelinePanelHeight(100)).toBe(108);
    expect(normalizeTimelinePanelHeight(437)).toBe(437);
  });

  it('scopes the saved height to the account and workspace', () => {
    expect(timelinePanelStorageKey('user-a', 'workspace-a')).not.toBe(timelinePanelStorageKey('user-a', 'workspace-b'));
    expect(timelinePanelStorageKey('user-b', 'workspace-a')).not.toBe(timelinePanelStorageKey('user-a', 'workspace-a'));
  });
});
