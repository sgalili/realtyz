/** Read-only recovery: never retry permissions, validation failures, or writes. */
export function isTransientReadError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const value = error as { status?: number; code?: string; name?: string; message?: string };
  if (value.status === 401 || value.status === 403 || value.code === '42501' || value.code?.startsWith('PGRST3')) return false;
  if (value.status === 408 || value.status === 429 || (value.status !== undefined && value.status >= 500)) return true;
  return value.name === 'AbortError' || value.name === 'TimeoutError'
    || /fetch|network|timeout|timed out|connection|load failed|temporarily unavailable|service unavailable|gateway/i.test(value.message ?? '')
    || ['57014', '57P01', '08006', 'PGRST000', 'PGRST001', 'PGRST002'].includes(value.code ?? '');
}

export const retryAccountRead = (failureCount: number, error: unknown) => failureCount < 2 && isTransientReadError(error);
export const accountRetryDelay = (attempt: number) => Math.min(300 * 2 ** attempt, 1200);

export async function withReadRetry<T>(read: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await read(); }
    catch (error) {
      if (!retryAccountRead(attempt, error)) throw error;
      await new Promise(resolve => setTimeout(resolve, accountRetryDelay(attempt)));
    }
  }
}