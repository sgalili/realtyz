import { describe, expect, it } from 'vitest';
import { walkthroughStore, type WalkthroughStep } from './appWalkthrough';

describe('walkthrough store', () => {
  it('retains the active step across hosts and can replay after completion', () => {
    const steps = [1, 2, 3, 4].map((n) => ({ title: `שלב ${n}`, body: '' })) as unknown as WalkthroughStep[];
    walkthroughStore.start(steps, '/profile', 'u1', 'ws1');
    walkthroughStore.move(2);
    expect(walkthroughStore.get()?.index).toBe(2);
    walkthroughStore.move(999);
    expect(walkthroughStore.get()?.index).toBe(2);
    walkthroughStore.stop();
    expect(walkthroughStore.get()).toBeNull();
    walkthroughStore.start(steps, '/public-listings', 'u1', 'ws1');
    expect(walkthroughStore.get()?.index).toBe(0);
    walkthroughStore.stop();
  });
});
