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
 * holds them for 5 seconds and closes them again, so the user sees that the strip is there.
 */
export function useSwipePeek(page: string, firstKey: string | null | undefined, open: (key: string) => void, close: (key: string) => void) {
  const done = useRef(false);
  const fns = useRef({ open, close });
  fns.current = { open, close };
  useEffect(() => {
    if (done.current || !firstKey) return;
    done.current = true;
    let closeTimer: number | undefined;
    const openTimer = window.setTimeout(() => {
      if (!claimSwipePeek(page)) return;
      fns.current.open(firstKey);
      closeTimer = window.setTimeout(() => fns.current.close(firstKey), 5000);
    }, 900);
    return () => { window.clearTimeout(openTimer); if (closeTimer) window.clearTimeout(closeTimer); };
  }, [page, firstKey]);
}
