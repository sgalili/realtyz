/**
 * Return-navigation helpers: remember the originating page (path + query +
 * hash) and scroll position so destination back buttons return the user to
 * the exact page and section they started from.
 */
export type ReturnState = { returnTo?: string; returnScroll?: number; restoreScroll?: number; returnHistoryIndex?: number };

export function returnState(): ReturnState {
  if (typeof window === "undefined") return {};
  const { pathname, search, hash } = window.location;
  return { returnTo: `${pathname}${search}${hash}`, returnScroll: window.scrollY };
}

export function readReturn(state: unknown): ReturnState | null {
  const s = state as ReturnState | null;
  return s && typeof s.returnTo === "string" && s.returnTo.startsWith("/") ? s : null;
}

/** Called only during navigation, never while rendering browser-visible data. */
export function dashboardNavigationState(state: unknown, destination: string): unknown {
  if (typeof window === 'undefined') return state;
  const existing = state && typeof state === 'object' ? state as Record<string, unknown> : {};
  const destinationPath = destination.split('?')[0]?.split('#')[0] ?? '';
  if (destinationPath.startsWith('/clients/') && destinationPath !== window.location.pathname) {
    if (existing.sidebarDirect === true) return state;
    return { ...returnState(), ...existing };
  }
  if (window.location.pathname !== '/dashboard' || destination.startsWith('?') || destination.startsWith('#') || destinationPath === '/dashboard') return state;
  const index = window.history.state?.__TSR_index;
  return { ...returnState(), ...(typeof index === 'number' ? { returnHistoryIndex:index } : {}), ...existing };
}
