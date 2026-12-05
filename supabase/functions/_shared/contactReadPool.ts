/** Request-local read pool: bounded parallel chunks without dropping any saved IDs. */
export function contactReadPool(signal?: AbortSignal) {
  let active = 0;
  const waiters: Array<() => void> = [];
  const run = async <T>(load: () => PromiseLike<T>): Promise<T> => {
    if (active >= 6) await new Promise<void>(resolve => waiters.push(resolve));
    else active++;
    try {
      signal?.throwIfAborted();
      return await load();
    } finally {
      const next = waiters.shift();
      if (next) next();
      else active--;
    }
  };
  return async <T>(ids: string[], load: (part: string[]) => PromiseLike<{ data: T[] | null; error: unknown }>) => {
    const results = await Promise.all(Array.from({ length: Math.ceil(ids.length / 150) }, (_, index) =>
      run(() => load(ids.slice(index * 150, (index + 1) * 150)))));
    const failure = results.find(result => result.error);
    return failure ? { data: null, error: failure.error } : { data: results.flatMap(result => result.data ?? []), error: null };
  };
}