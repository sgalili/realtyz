import { useCallback, useEffect, useState } from 'react';

const EVENT = 'session-hidden-change';
const read = (key: string) => { try { return sessionStorage.getItem(`hidden:${key}`) === '1'; } catch { return false; } };

/** A line the user closed stays hidden for this browser session only, and shows again on the next visit. */
export function useSessionHidden(key: string) {
  const [hidden, setHidden] = useState(() => read(key));
  useEffect(() => {
    const sync = () => setHidden(read(key));
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, [key]);
  const set = useCallback((value: boolean) => {
    try { if (value) sessionStorage.setItem(`hidden:${key}`, '1'); else sessionStorage.removeItem(`hidden:${key}`); } catch { /* private mode */ }
    window.dispatchEvent(new Event(EVENT));
  }, [key]);
  return [hidden, set] as const;
}
