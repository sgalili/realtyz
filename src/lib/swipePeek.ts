import { useEffect, useRef } from 'react';

/** Hours between automatic swipe demos on the same page. */
export const SWIPE_PEEK_HOURS = 12;
const key = (page: string) => `toraff:swipe-peek:${page}`;

/** True once per SWIPE_PEEK_HOURS for a page, and records the demo. */
export function claimSwipePeek(page: string, now = Date.now()): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
    const last = Number(window.localStorage.getItem(key(page)) ?? 0);
    if (last && now - last < SWIPE_PEEK_HOURS * 3600_000) return false;
    window.localStorage.setItem(key(page), String(now));
    return true;
  } catch { return false; }
}

/**
 * The first visit to a page with swipe actions in SWIPE_PEEK_HOURS opens the first row's actions,
 * holds them for 4 seconds, a second after the page opens, and closes them again, so the user sees that the strip is there.
 */
export function useSwipePeek(page: string, firstKey: string | null | undefined, open: (key: string) => void, close: (key: string) => void) {
  const done = useRef(false);
  const closeTimer = useRef<number | undefined>(undefined);
  const fns = useRef({ open, close });
  fns.current = { open, close };
  // The close timer lives outside the effect, so a list that refetches or reorders while the
  // strip is open does not cut the 4 seconds short; it is only cleared when the page closes.
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);
  useEffect(() => {
    // done is set only once the demo really starts: a list that reorders while it loads used to
    // cancel the pending timer after marking it done, so the demo never ran.
    if (done.current || !firstKey) return;
    const openTimer = window.setTimeout(() => {
      done.current = true;
      if (!claimSwipePeek(page)) return;
      fns.current.open(firstKey);
      closeTimer.current = window.setTimeout(() => fns.current.close(firstKey), 4000);
    }, 1000);
    return () => window.clearTimeout(openTimer);
  }, [page, firstKey]);
}
