import { useSyncExternalStore, type ReactNode } from 'react';

/** Identity of the Rita chat open inside Super Admin, shown in the blue hero in place of the section switcher. */
export type RitaChatHeroIdentity = { name: string; avatarUrl: string | null; onAvatar?: () => void; onBack?: () => void; backLabel?: string; /** Shown in the hero's right corner (Rita's mode for this person). */ extra?: ReactNode };

let current: RitaChatHeroIdentity | null = null;
const listeners = new Set<() => void>();

export function setRitaChatHero(next: RitaChatHeroIdentity | null) {
  current = next;
  listeners.forEach(listener => listener());
}

export function useRitaChatHero() {
  return useSyncExternalStore(
    listener => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    () => current,
    () => null,
  );
}
