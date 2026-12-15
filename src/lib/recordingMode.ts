import { useEffect, useState } from 'react';

/**
 * Screen recording mode for tutorial videos: hides the demo banner and the signup and login buttons.
 * Turned on with ?recording=1 and off with ?recording=0 (or from the super admin recording card); kept per browser.
 */
const KEY = 'toraff:recording-mode';
const EVENT = 'toraff:recording-mode';

export function readRecordingMode(): boolean {
  try { return globalThis.localStorage?.getItem(KEY) === '1'; } catch { return false; }
}

export function setRecordingMode(on: boolean) {
  try { if (on) globalThis.localStorage?.setItem(KEY, '1'); else globalThis.localStorage?.removeItem(KEY); } catch { /* storage blocked */ }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENT));
}

export function useRecordingMode(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const flag = new URLSearchParams(window.location.search).get('recording');
    if (flag === '1' || flag === '0') setRecordingMode(flag === '1');
    const sync = () => setOn(readRecordingMode());
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', sync);
    return () => { window.removeEventListener(EVENT, sync); window.removeEventListener('storage', sync); };
  }, []);
  return on;
}
