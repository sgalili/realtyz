/** Request-local recovery for contact reads, including authorization's GETs. Never replay writes. */
export function contactReadFetch(parent: AbortSignal, transport: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const source = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    for (let attempt = 0; ; attempt++) {
      parent.throwIfAborted();
      source?.throwIfAborted();
      const controller = new AbortController();
      const cancel = () => controller.abort();
      parent.addEventListener('abort', cancel, { once: true });
      source?.addEventListener('abort', cancel, { once: true });
      // Two slow authorization GETs must leave room inside the 25s list deadline.
      // RPCs and writes retain their original timeout and are never replayed.
      const timer = setTimeout(cancel, method === 'GET' ? 4000 : 8000);
      try {
        const response = await transport(input, { ...init, signal: controller.signal });
        if (method === 'GET' && attempt === 0 && [502, 503, 504].includes(response.status)) {
          await response.body?.cancel();
          continue;
        }
        return response;
      } catch (error) {
        if (method !== 'GET' || attempt > 0 || parent.aborted || source?.aborted) throw error;
      } finally {
        clearTimeout(timer);
        parent.removeEventListener('abort', cancel);
        source?.removeEventListener('abort', cancel);
      }
    }
  };
}