import { QueryClient } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { localInventoryOptions } from './propertyInventoryQuery';
const mocks = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('./propertySearch', () => ({ searchLocalListings: mocks.read }));
afterEach(() => mocks.read.mockReset());
it('reuses loaded inventory when navigating back within the same account and workspace', async () => {
  const client = new QueryClient();
  mocks.read.mockResolvedValue([{ localId: 'existing-property' }]);
  const options = localInventoryOptions('account-a', 'office-a');
  await client.fetchQuery(options);
  expect(await client.fetchQuery(options)).toEqual([{ localId: 'existing-property' }]);
  expect(mocks.read).toHaveBeenCalledTimes(1);
});
it('never shares inventory across accounts or workspaces', async () => {
  const client = new QueryClient();
  mocks.read.mockResolvedValueOnce([{ localId: 'a' }]).mockResolvedValueOnce([{ localId: 'b' }]).mockResolvedValueOnce([{ localId: 'c' }]);
  await client.fetchQuery(localInventoryOptions('account-a', 'office-a'));
  expect(await client.fetchQuery(localInventoryOptions('account-a', 'office-b'))).toEqual([{ localId: 'b' }]);
  expect(await client.fetchQuery(localInventoryOptions('account-b', 'office-a'))).toEqual([{ localId: 'c' }]);
  expect(mocks.read).toHaveBeenCalledTimes(3);
});
it('preserves previously loaded inventory during a failed background refresh', async () => {
  const client = new QueryClient();
  const options = localInventoryOptions('account-a', 'office-a');
  mocks.read.mockResolvedValueOnce([{ localId: 'existing-property' }]);
  await client.fetchQuery(options);
  await client.invalidateQueries({ queryKey: options.queryKey });
  mocks.read.mockRejectedValue({ status: 503 });
  await expect(client.fetchQuery(options)).rejects.toEqual({ status: 503 });
  expect(client.getQueryData(options.queryKey)).toEqual([{ localId: 'existing-property' }]);
});