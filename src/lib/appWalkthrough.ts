import { useSyncExternalStore } from 'react';

export const APP_TOUR_EVENT = 'realtyz:start-tour';
/** Per user flag in localStorage: set only by "הבנתי", after which the first-login tour never opens by itself again. */
export const appTourSeenKey = (userId: string) => `toraff:app-tour-auto:${userId}`;
export type WalkthroughStep = {
  title: string;
  body: string;
  selector?: string;
  path?: string;
  sidebar?: boolean;
};
type Session = { steps: WalkthroughStep[]; index: number; origin: string; userId: string; workspaceId: string };
let session: Session | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
export const walkthroughStore = {
  get: () => session,
  subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  start(steps: WalkthroughStep[], origin: string, userId: string, workspaceId: string) {
    session = { steps, index: 0, origin, userId, workspaceId }; emit();
  },
  move(index: number) {
    if (!session || index < 0 || index >= session.steps.length) return;
    session = { ...session, index }; emit();
  },
  stop() { session = null; emit(); },
};
export const useWalkthrough = () => useSyncExternalStore(walkthroughStore.subscribe, walkthroughStore.get, walkthroughStore.get);

