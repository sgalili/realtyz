import { delay } from './concurrency.ts';
import { advanceExternalFailedSource } from '../supabase/functions/_shared/importItemFailure.ts';

/** Read-only retries: never replay a machine save after an uncertain acknowledgement. */
export async function retrySourceRead<T>(read: () => Promise<T>, wait = delay, random = Math.random): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await read(); }
    catch (error) {
      const failure = error as { status?: number; name?: string };
      if (attempt >= 2 || !(failure.status === 504 || failure.name === 'TimeoutError')) throw error;
      await wait((attempt + 1) * 1000 + Math.floor(random() * 500));
    }
  }
}

/** Preserve the exact source context for one later, single-item recovery pass. */
export function deferTimeoutSource(c: Record<string, any>, url: string, now = Date.now()) {
  if (c.timeoutRecoveryUrls?.includes(url)) return false;
  const context = c.activeBroker?.listing_urls?.includes(url) ? { broker: { ...c.activeBroker, listing_urls: [url] } }
    : c.workerDeveloper?.pendingUrls?.includes(url) ? { developer: structuredClone(c.workerDeveloper), saved: c.workerDeveloperSaved }
    : c.workerBrokerPageUrls?.includes(url) ? { page: true, entity: c.workerEntities?.find((e: any) => e.url === c.workerBrokerSourceUrl) }
    : c.workerFrontier?.includes(url) ? { directory: true }
    : { entity: c.workerEntities?.find((e: any) => e.url === url) };
  if (!advanceExternalFailedSource(c, url)) return false;
  c.deferredSources ??= [];
  if (!c.deferredSources.some((item: any) => item.url === url)) c.deferredSources.push({ url, readyAt: now + 30000, ...context });
  if (c.itemRetries) delete c.itemRetries[url];
  c.recoveryBatchSize = 1;
  c.waitUntil = null; c.waitReason = null;
  return true;
}

export function restoreDeferredSource(c: Record<string, any>, now = Date.now()): 'none' | 'waiting' | 'restored' {
  const items = c.deferredSources ?? [];
  if (!items.length) return 'none';
  const index = items.findIndex((item: any) => item.readyAt <= now);
  if (index < 0) {
    c.waitUntil = Math.min(...items.map((item: any) => item.readyAt)); c.waitReason = 'transient_retry';
    return 'waiting';
  }
  const [item] = items.splice(index, 1);
  c.timeoutRecoveryUrls = [...new Set([...(c.timeoutRecoveryUrls ?? []), item.url])];
  c.activeTimeoutRecovery = item.url;
  if (item.broker) { c.activeBroker = item.broker; c.workerListingDoneUrls = []; }
  else if (item.developer) {
    c.workerDeveloper = structuredClone(c.completedDeveloperWork?.[item.developer.url] ?? item.developer); c.workerDeveloper.pendingUrls = [item.url];
    c.workerDeveloperSaved = c.workerDeveloperTotals?.[item.developer.url] ?? item.saved;
    c.workerProcessed = c.workerProcessed.filter((url: string) => url !== item.developer.url);
  } else if (item.directory) c.workerFrontier.push(item.url);
  else if (item.entity) {
    c.workerProcessed = c.workerProcessed.filter((url: string) => url !== item.entity.url);
    if (item.page) c.workerBrokerFailedPages = (c.workerBrokerFailedPages ?? []).filter((url: string) => url !== item.url);
  }
  c.waitUntil = null; c.waitReason = null;
  return 'restored';
}