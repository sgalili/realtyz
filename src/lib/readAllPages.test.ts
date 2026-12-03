import { describe, expect, it, vi } from 'vitest';
import { readAllPages } from './readAllPages';

describe('existing account directory pagination', () => {
  it('finds an existing account beyond the first 1000 rows', async () => {
    const rows = Array.from({ length: 1001 }, (_, id) => ({ id, name: id === 1000 ? 'בן לגזיאל' : String(id) }));
    const result = await readAllPages(async (from, to) => ({ data: rows.slice(from, to + 1), error: null }));
    expect(result).toHaveLength(1001);
    expect(result.find(row => row.name === 'בן לגזיאל')?.id).toBe(1000);
  });
  it('reports failed pages instead of silently presenting partial accounts', async () => {
    const read = vi.fn().mockResolvedValueOnce({ data: [1, 2], error: null }).mockResolvedValueOnce({ data: null, error: new Error('offline') });
    await expect(readAllPages(read, 2)).rejects.toThrow('offline');
  });
  it('preserves temporary HTTP failures so account reads can retry silently', async () => {
    await expect(readAllPages(async () => ({ data: null, error: { message: 'busy' }, status: 503 })))
      .rejects.toMatchObject({ status: 503, message: 'busy' });
  });
});