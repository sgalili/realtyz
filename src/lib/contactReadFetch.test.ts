import { afterEach, expect, it, vi } from 'vitest';
import { contactReadFetch } from '../../supabase/functions/_shared/contactReadFetch';

afterEach(() => vi.useRealTimers());
it('recovers a cancelled database GET once and returns the saved queue', async () => {
  const transport = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(JSON.stringify({ code: '57014' }), { status: 500 }))
    .mockResolvedValueOnce(new Response(JSON.stringify([{ id: 'saved' }])));
  const response = await contactReadFetch(new AbortController().signal, transport)('https://example.test/rest/v1/broker_invite_queue');
  expect(await response.json()).toEqual([{ id: 'saved' }]);
  expect(transport).toHaveBeenCalledTimes(2);
});
it.each(['42501', '42703', '42P01'])('does not replay permanent database GET error %s', async code => {
  const transport = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ code }), { status: 500 }));
  const response = await contactReadFetch(new AbortController().signal, transport)('https://example.test/rest/v1/broker_invite_queue');
  expect(await response.json()).toEqual({ code });
  expect(transport).toHaveBeenCalledTimes(1);
});
it('does not replay a cancelled database write', async () => {
  const transport = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ code: '57014' }), { status: 500 }));
  expect((await contactReadFetch(new AbortController().signal, transport)('https://example.test/rest/v1/broker_invite_queue', { method: 'POST' })).status).toBe(500);
  expect(transport).toHaveBeenCalledTimes(1);
});
it('stops after the second cancelled database read', async () => {
  const transport = vi.fn<typeof fetch>().mockImplementation(async () => new Response(JSON.stringify({ code: '57014' }), { status: 500 }));
  expect((await contactReadFetch(new AbortController().signal, transport)('https://example.test/rest/v1/broker_invite_queue')).status).toBe(500);
  expect(transport).toHaveBeenCalledTimes(2);
});
it('recovers a stalled authorization GET once within the contact deadline', async () => {
  vi.useFakeTimers();
  const transport = vi.fn<typeof fetch>()
    .mockImplementationOnce((_input, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    }))
    .mockResolvedValueOnce(new Response('{}'));
  const work = contactReadFetch(new AbortController().signal, transport)('https://example.test/auth');
  await vi.advanceTimersByTimeAsync(4000);
  expect((await work).status).toBe(200);
  expect(transport).toHaveBeenCalledTimes(2);
});
it('never retries a POST, including an RPC or mutation', async () => {
  const transport = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('offline'));
  await expect(contactReadFetch(new AbortController().signal, transport)('https://example.test/rpc', { method: 'POST' })).rejects.toThrow('offline');
  expect(transport).toHaveBeenCalledTimes(1);
});
it('cancels authorization with the parent request without another attempt', async () => {
  const parent = new AbortController();
  const transport = vi.fn<typeof fetch>().mockImplementation((_input, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
  }));
  const work = contactReadFetch(parent.signal, transport)('https://example.test/auth');
  parent.abort();
  await expect(work).rejects.toMatchObject({ name: 'AbortError' });
  expect(transport).toHaveBeenCalledTimes(1);
});
it.each([401, 403])('preserves rejected authorization %s without retrying', async status => {
  const transport = vi.fn<typeof fetch>().mockResolvedValue(new Response('{}', { status }));
  expect((await contactReadFetch(new AbortController().signal, transport)('https://example.test/auth')).status).toBe(status);
  expect(transport).toHaveBeenCalledTimes(1);
});
it('bounds a repeated GET failure to two attempts', async () => {
  const transport = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('offline'));
  await expect(contactReadFetch(new AbortController().signal, transport)('https://example.test/auth')).rejects.toThrow('offline');
  expect(transport).toHaveBeenCalledTimes(2);
});
it('recovers a temporary GET response without treating denied access as success', async () => {
  const transport = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('{}', { status: 503 })).mockResolvedValueOnce(new Response('{}', { status: 403 }));
  expect((await contactReadFetch(new AbortController().signal, transport)('https://example.test/auth')).status).toBe(403);
  expect(transport).toHaveBeenCalledTimes(2);
});
it('recovers two sequential stalled authorization reads before the list deadline', async () => {
  vi.useFakeTimers();
  const stall: typeof fetch = (_input, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
  });
  const transport = vi.fn<typeof fetch>().mockImplementationOnce(stall)
    .mockResolvedValueOnce(new Response('{}')).mockImplementationOnce(stall)
    .mockResolvedValueOnce(new Response('{}'));
  const read = contactReadFetch(new AbortController().signal, transport);
  const started = Date.now();
  const work = (async () => {
    await read('https://example.test/auth');
    return read('https://example.test/role');
  })();
  await vi.advanceTimersByTimeAsync(8000);
  expect((await work).status).toBe(200);
  expect(Date.now() - started).toBe(8000);
  expect(transport).toHaveBeenCalledTimes(4);
});
it('keeps the eight-second RPC budget without replaying the POST', async () => {
  vi.useFakeTimers();
  const transport = vi.fn<typeof fetch>().mockImplementation((_input, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
  }));
  const work = contactReadFetch(new AbortController().signal, transport)('https://example.test/rpc', { method: 'POST' }).catch(error => error);
  await vi.advanceTimersByTimeAsync(7999);
  expect(transport.mock.calls[0]?.[1]?.signal?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(await work).toMatchObject({ name: 'AbortError' });
  expect(transport).toHaveBeenCalledTimes(1);
});
