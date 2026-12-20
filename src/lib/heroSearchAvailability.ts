import { useEffect, useState } from 'react';

/**
 * Site rule: when a list has nothing yet (completely empty, not filtered to zero) there is nothing
 * to search, so the hero magnifier and the search field are hidden. A page reports its list state
 * under a key; the hero reads it. Loading (undefined) never counts as empty, so nothing flashes.
 */
const EVENT = 'hero-search:availability';
const emptyKeys = new Set<string>();

export function setHeroSearchEmpty(key: string, empty: boolean) {
  if (emptyKeys.has(key) === empty) return;
  if (empty) emptyKeys.add(key); else emptyKeys.delete(key);
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(EVENT, { detail: { key } }));
}

export function isHeroSearchEmpty(key: string) {
  return emptyKeys.has(key);
}

/** Page side: report whether the list behind `key` is empty. Pass undefined while loading. */
export function useReportHeroSearchEmpty(key: string, empty: boolean | undefined) {
  useEffect(() => {
    setHeroSearchEmpty(key, empty === true);
  }, [key, empty]);
  useEffect(() => () => setHeroSearchEmpty(key, false), [key]);
}

/** Hero side: true when the page reported its list under `key` as empty. */
export function useHeroSearchEmpty(key: string | undefined) {
  const [empty, setEmpty] = useState(() => (key ? emptyKeys.has(key) : false));
  useEffect(() => {
    if (!key) { setEmpty(false); return; }
    setEmpty(emptyKeys.has(key));
    const onChange = () => setEmpty(emptyKeys.has(key));
    window.addEventListener(EVENT, onChange);
    return () => window.removeEventListener(EVENT, onChange);
  }, [key]);
  return empty;
}
