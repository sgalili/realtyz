import test from 'node:test';
import assert from 'node:assert/strict';
import { deferTimeoutSource, restoreDeferredSource, retrySourceRead } from './sourceRecovery.ts';

test('504 reads receive two short staggered retries before deferral', async () => {
  let reads = 0; const waits: number[] = [];
  const result = await retrySourceRead(async () => { if (++reads < 3) throw { status: 504 }; return 'html'; }, async ms => { waits.push(ms); }, () => 0.5);
  assert.equal(result, 'html'); assert.equal(reads, 3); assert.deepEqual(waits, [1250, 2250]);
});
test('authorization failures and uncertain saves are never replayed by read recovery', async () => {
  let reads = 0;
  await assert.rejects(retrySourceRead(async () => { reads++; throw new Error('Forbidden'); }));
  assert.equal(reads, 1);
});
test('deferred listings preserve broker ownership and retry only that item after siblings', () => {
  const c: Record<string, any> = { activeBroker: { broker_id: 'owner-b', listing_urls: ['bad', 'next'] }, workerListingDoneUrls: [], workerProcessed: [], itemRetries: { bad: 1 } };
  assert.equal(deferTimeoutSource(c, 'bad', 1000), true);
  assert.deepEqual(c.workerListingDoneUrls, ['bad']); assert.equal(c.deferredSources.length, 1);
  assert.equal(restoreDeferredSource(c, 2000), 'waiting');
  assert.equal(restoreDeferredSource(c, 31000), 'restored');
  assert.equal(c.activeBroker.broker_id, 'owner-b'); assert.deepEqual(c.activeBroker.listing_urls, ['bad']);
  assert.equal(c.deferredSources.length, 0); assert.equal(deferTimeoutSource(c, 'bad', 40000), false);
});
test('directory timeouts do not discard frontier siblings or loop forever', () => {
  const c: Record<string, any> = { workerFrontier: ['bad', 'next'], workerProcessed: [] };
  assert.equal(deferTimeoutSource(c, 'bad', 0), true); assert.deepEqual(c.workerFrontier, ['next']);
  assert.equal(restoreDeferredSource(c, 30000), 'restored'); assert.deepEqual(c.workerFrontier, ['next', 'bad']);
});
test('developer recovery keeps later successful projects and their saved counters', () => {
  const c: Record<string, any> = { workerDeveloper: { url: 'developer', pendingUrls: ['bad', 'next'], projects: ['old'] }, workerProcessed: [], workerDeveloperSaved: { projects: 1, units: 2 } };
  assert.equal(deferTimeoutSource(c, 'bad', 0), true);
  c.completedDeveloperWork = { developer: { url: 'developer', pendingUrls: [], projects: ['old', 'new'] } };
  c.workerDeveloperTotals = { developer: { projects: 2, units: 5 } };
  c.workerProcessed = ['developer'];
  assert.equal(restoreDeferredSource(c, 30000), 'restored');
  assert.deepEqual(c.workerDeveloper.projects, ['old', 'new']); assert.deepEqual(c.workerDeveloperSaved, { projects: 2, units: 5 }); assert.deepEqual(c.workerProcessed, []);
});