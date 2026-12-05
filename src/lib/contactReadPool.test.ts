import { expect, it } from 'vitest';
import { contactReadPool } from '../../supabase/functions/_shared/contactReadPool';
import { readAllRows } from '../../supabase/functions/_shared/readAllRows';

it('returns every ID in order across simultaneous reads with at most six requests', async () => {
  const read = contactReadPool();
  const ids = Array.from({ length: 1316 }, (_, i) => String(i));
  let active = 0, peak = 0;
  const load = async (part: string[]) => {
    active++; peak = Math.max(peak, active);
    await new Promise(resolve => setTimeout(resolve, 1));
    active--;
    return { data: part, error: null };
  };
  const [first, second] = await Promise.all([read(ids, load), read(ids, load)]);
  expect(first.data).toEqual(ids);
  expect(second.data).toEqual(ids);
  expect(peak).toBe(6);
});

it('fails closed instead of returning a partial contact list', async () => {
  const read = contactReadPool();
  const failure = new Error('unavailable');
  const result = await read(Array.from({ length: 301 }, (_, i) => String(i)), async part =>
    part.includes('150') ? { data: null, error: failure } : { data: part, error: null });
  expect(result).toEqual({ data: null, error: failure });
});

it('does not start queued requests after the deadline', async () => {
  const controller = new AbortController();
  const read = contactReadPool(controller.signal);
  let started = 0;
  await expect(read(Array.from({ length: 1500 }, (_, i) => String(i)), async part => {
    started++;
    await Promise.resolve();
    controller.abort();
    return { data: part, error: null };
  })).rejects.toThrow();
  expect(started).toBe(6);
});

it('reads eligibility beyond the API row cap without omitting waiting accounts', async () => {
  const ids = Array.from({ length: 1317 }, (_, i) => String(i));
  const pages: number[] = [];
  const result = await readAllRows<string>(async (from, to) => {
    pages.push(from);
    return { data: ids.slice(from, to + 1), error: null };
  });
  expect(result).toEqual(ids);
  expect(pages).toEqual([0, 500, 1000]);
});