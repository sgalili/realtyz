import { useEffect, useState } from 'react';

/** State that survives leaving the page and a refresh in the same browser session. */
export function useSessionState<T>(key: string, initial: T, valid: (value: unknown) => value is T = (v): v is T => v !== undefined) {
  const [value, setValue] = useState<T>(() => {
    try { const raw = sessionStorage.getItem(`state:${key}`); if (raw != null) { const parsed: unknown = JSON.parse(raw); if (valid(parsed)) return parsed; } } catch { /* fall back */ }
    return initial;
  });
  useEffect(() => { try { sessionStorage.setItem(`state:${key}`, JSON.stringify(value)); } catch { /* private mode */ } }, [key, value]);
  return [value, setValue] as const;
}
