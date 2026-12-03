import { describe, expect, it, vi } from 'vitest';
import { isTransientReadError, withReadRetry } from './readResilience';

describe('silent account read recovery', () => {
  it('automatically retries a transient failure before returning the account', async () => {
    const read = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue({ id: 'existing-account', properties: 9 });
    expect(await withReadRetry(read)).toEqual({ id: 'existing-account', properties: 9 });
    expect(read).toHaveBeenCalledTimes(2);
  });
  it('stops after three read attempts', async () => {
    const read = vi.fn().mockRejectedValue({ status: 503 });
    await expect(withReadRetry(read)).rejects.toEqual({ status: 503 });
    expect(read).toHaveBeenCalledTimes(3);
  });
  it('never retries a denied membership', async () => {
    const read = vi.fn().mockRejectedValue({ code: '42501', message: 'permission denied' });
    await expect(withReadRetry(read)).rejects.toMatchObject({ code: '42501' });
    expect(read).toHaveBeenCalledTimes(1);
    expect(isTransientReadError({ status: 403, message: 'network forbidden' })).toBe(false);
  });
});