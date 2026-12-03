import { render, waitFor } from '@testing-library/react';
import { Suspense } from 'react';
import { expect, it, vi } from 'vitest';
import { lazyWithRetry, preloadRouteCode } from './lazyWithRetry';
it('deduplicates page-code warming and navigation without loading account data', async () => {
  const factory = vi.fn().mockResolvedValue({ default: () => null });
  const Page = lazyWithRetry(factory, ['/test-speed']);
  preloadRouteCode('/test-speed?side=demand');
  preloadRouteCode('/test-speed');
  render(<Suspense fallback={null}><Page /></Suspense>);
  await waitFor(() => expect(factory).toHaveBeenCalledTimes(1));
});
it('allows a failed intent preload to retry on actual navigation', async () => {
  const factory = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue({ default: () => null });
  const Page = lazyWithRetry(factory, ['/test-retry']);
  preloadRouteCode('/test-retry');
  await new Promise(resolve => setTimeout(resolve, 0));
  render(<Suspense fallback={null}><Page /></Suspense>);
  await waitFor(() => expect(factory).toHaveBeenCalledTimes(2));
});