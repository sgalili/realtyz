import { afterEach, expect, it, vi } from 'vitest';
import { avatarRequestFetch, boundedAvatarMap, withAvatarDeadline } from '../../supabase/functions/_shared/avatarRequestBudget';

afterEach(() => vi.useRealTimers());

it('cancels a stalled read with its request and never replays it', async () => {
  const parent = new AbortController();
  const transport = vi.fn<typeof fetch>().mockImplementation((_input, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
  }));
  const work = avatarRequestFetch(parent.signal, transport)('https://example.test/photo');
  parent.abort();
  await expect(work).rejects.toMatchObject({ name: 'AbortError' });
  expect(transport).toHaveBeenCalledTimes(1);
});

it('never starts transport after the request deadline', async () => {
  const parent = new AbortController();
  const transport = vi.fn<typeof fetch>();
  parent.abort();
  expect(() => avatarRequestFetch(parent.signal, transport)('https://example.test/photo')).toThrow();
  expect(transport).not.toHaveBeenCalled();
});

it('preserves provider throttling without retrying it', async () => {
  const transport = vi.fn<typeof fetch>().mockResolvedValue(new Response('{}', { status: 429 }));
  expect((await avatarRequestFetch(new AbortController().signal, transport)('https://example.test/photo')).status).toBe(429);
  expect(transport).toHaveBeenCalledTimes(1);
});

it('stops starting photos on throttling and retains the in-progress results', async () => {
  const work = vi.fn(async (row: number) => ({ row, status: row === 0 ? 'rate_limited' : 'updated' }));
  const results = await boundedAvatarMap(Array.from({ length: 200 }, (_, i) => i), work, r => r?.status === 'rate_limited');
  expect(work).toHaveBeenCalledTimes(4);
  expect(results.filter(Boolean)).toHaveLength(4);
  expect(results[3]).toEqual({ row: 3, status: 'updated' });
  expect(results[4]).toBeUndefined();
});

it('keeps completed photos but does not start the rest after the batch deadline', async () => {
  vi.useFakeTimers();
  const deadline = Date.now() + 18_000;
  const work = vi.fn(async (row: number) => {
    await new Promise(resolve => setTimeout(resolve, 6000));
    return row;
  });
  const pending = boundedAvatarMap(Array.from({ length: 200 }, (_, i) => i), work, () => Date.now() >= deadline);
  await vi.advanceTimersByTimeAsync(18_000);
  const results = await pending;
  expect(work).toHaveBeenCalledTimes(12);
  expect(results[11]).toBe(11);
  expect(results[12]).toBeUndefined();
});

it('completes a small batch in its original row order', async () => {
  expect(await boundedAvatarMap([1, 2], async row => row * 10, () => false)).toEqual([10, 20]);
});

it('answers a stalled request at 25 seconds and cancels its outstanding reads', async () => {
  vi.useFakeTimers();
  let signal: AbortSignal | undefined;
  const timeout = vi.fn(() => new Response(JSON.stringify({ supported: false, partial: true }), { status: 200 }));
  const pending = withAvatarDeadline(parent => { signal = parent; return new Promise(() => {}); }, timeout);
  await vi.advanceTimersByTimeAsync(24999);
  expect(timeout).not.toHaveBeenCalled();
  expect(signal?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  const response = await pending;
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ supported: false, partial: true });
  expect(signal?.aborted).toBe(true);
});

it('retains denied authorization and clears its deadline timer', async () => {
  vi.useFakeTimers();
  const timeout = vi.fn(() => new Response('{}'));
  expect((await withAvatarDeadline(async () => new Response('{"error":"unauthorized"}', { status: 401 }), timeout)).status).toBe(401);
  await vi.advanceTimersByTimeAsync(25000);
  expect(timeout).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});