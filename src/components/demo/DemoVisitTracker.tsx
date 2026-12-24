import { useEffect, useRef } from 'react';
import { useLocation } from '@/lib/router-compat';
import { demoRef, trackDemo } from '@/lib/demoLinkTracking';

/** Pages and time in the demo, for a visitor who came from a personal demo link. Nothing for anyone else. */
export function DemoVisitTracker() {
  const { pathname } = useLocation();
  const page = useRef<{ path: string; at: number; visibleMs: number; shownAt: number | null } | null>(null);
  useEffect(() => {
    const code = demoRef();
    if (!code || !pathname.startsWith('/demo')) return;
    const close = () => {
      const p = page.current; if (!p) return;
      const ms = p.visibleMs + (p.shownAt ? Date.now() - p.shownAt : 0);
      trackDemo(code, 'leave', p.path, ms); page.current = null;
    };
    close();
    page.current = { path: pathname, at: Date.now(), visibleMs: 0, shownAt: document.visibilityState === 'visible' ? Date.now() : null };
    trackDemo(code, 'page', pathname);
    // Time counts only while the tab is in front of him.
    const vis = () => {
      const p = page.current; if (!p) return;
      if (document.visibilityState === 'visible') p.shownAt = Date.now();
      else if (p.shownAt) { p.visibleMs += Date.now() - p.shownAt; p.shownAt = null; }
    };
    window.addEventListener('pagehide', close);
    document.addEventListener('visibilitychange', vis);
    return () => { window.removeEventListener('pagehide', close); document.removeEventListener('visibilitychange', vis); close(); };
  }, [pathname]);
  return null;
}
