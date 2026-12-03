import { lazy, type ComponentType } from "react";

const RELOAD_KEY = "chunk-reload-at";
const routePreloads = new Map<string, () => Promise<unknown>>();

/** Warm only page code on navigation intent; never fetch or mutate account data. */
export function preloadRouteCode(href: string) {
  const path = href.split(/[?#]/)[0]?.replace(/^\/demo\/(broker|partner|developer|owner)/, '') || '/';
  void routePreloads.get(path)?.().catch(() => {});
}

/**
 * Wraps React.lazy so that a failed dynamic import (usually a stale chunk hash
 * after a new deploy) triggers one retry and then a single hard reload.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
  paths: string[] = [],
) {
  let pending: Promise<{ default: T }> | undefined;
  const load = () => pending ??= factory().catch(error => { pending = undefined; throw error; });
  for (const path of paths) routePreloads.set(path, load);
  return lazy(async () => {
    try {
      const mod = await load();
      sessionStorage.removeItem(RELOAD_KEY);
      return mod;
    } catch (err) {
      // one silent retry (transient network / cache miss)
      try {
        return await load();
      } catch {
        const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
        if (Date.now() - last > 15000) {
          sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
          window.location.reload();
          // never resolves; page is reloading
          return new Promise<{ default: T }>(() => {});
        }
        throw err;
      }
    }
  });
}
