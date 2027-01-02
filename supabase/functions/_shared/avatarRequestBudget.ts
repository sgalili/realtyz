/** Each avatar request owns its cancellation; no cross-request promises or retries. */
export function avatarRequestFetch(parent: AbortSignal, transport: typeof fetch = fetch): typeof fetch {
  return (input, init) => {
    parent.throwIfAborted();
    const source = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    const signal = AbortSignal.any([parent, AbortSignal.timeout(8000), ...(source ? [source] : [])]);
    return transport(input, { ...init, signal });
  };
}

/** Bound the entire HTTP response, including authorization, reads and image bodies. */
export async function withAvatarDeadline(work: (signal: AbortSignal) => Promise<Response>, timeoutResponse: () => Response): Promise<Response> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<Response>(resolve => {
    timer = setTimeout(() => { controller.abort(); resolve(timeoutResponse()); }, 25000);
  });
  try {
    return await Promise.race([work(controller.signal), deadline]);
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

/** Stop starting new photos on a deadline or provider throttle; keep completed results. */
export async function boundedAvatarMap<T, R>(
  rows: T[], work: (row: T) => Promise<R>, shouldStop: (result?: R) => boolean,
): Promise<(R | undefined)[]> {
  const results: (R | undefined)[] = new Array(rows.length);
  let next = 0;
  let stopped = false;
  await Promise.all(Array.from({ length: Math.min(4, rows.length) }, async () => {
    while (next < rows.length && !stopped && !shouldStop()) {
      const index = next++;
      const row = rows[index];
      if (row === undefined) continue;
      const result = await work(row);
      results[index] = result;
      if (shouldStop(result)) stopped = true;
    }
  }));
  return results;
}