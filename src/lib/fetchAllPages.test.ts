import { describe, expect, it, vi } from 'vitest';
import { fetchAllPages } from './fetchAllPages';

describe('fetchAllPages', () => {
  it('continues beyond the first 1,000 rows until the final short page', async () => {
    const fetchPage = vi.fn(async (from: number, to: number) => {
      const size = from === 0 ? 1000 : 2;
      return { data: Array.from({ length: size }, (_, index) => from + index), error: null };
    });
    const rows = await fetchAllPages<number>(fetchPage);
    expect(rows).toHaveLength(1002);
    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(fetchPage).toHaveBeenLastCalledWith(1000, 1999);
  });

  it('returns zero rows for an empty source', async () => {
    await expect(fetchAllPages(async () => ({ data: [], error: null }))).resolves.toEqual([]);
  });

  it('fails instead of returning a misleading partial list', async () => {
    await expect(fetchAllPages(async () => ({ data: null, error: new Error('read failed') }))).rejects.toThrow('read failed');
  });
});
