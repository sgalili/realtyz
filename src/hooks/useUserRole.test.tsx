import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { useUserRole, userRolesQueryKey } from './useUserRole';

const state = vi.hoisted(() => ({ user: { id: 'broker-a' }, rpc: vi.fn() }));
vi.mock('./useAuth', () => ({ useAuth: () => ({ user: state.user }) }));
vi.mock('./useWorkspace', () => ({ useWorkspace: () => ({ activeWorkspaceId: state.user.id, loading: false }) }));
vi.mock('@/components/demo/PublicWorkspaceProvider', () => ({ usePublicWorkspace: () => null }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: () => ({ abortSignal: state.rpc }) } }));
afterEach(() => { cleanup(); state.user = { id: 'broker-a' }; state.rpc.mockReset(); });
function setup(client = new QueryClient()) {
  return { client, ...renderHook(() => useUserRole(), { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> }) };
}
it('silently recovers an initial transient account read before showing an error', async () => {
  state.rpc.mockResolvedValueOnce({ error: { message: 'Failed to fetch' } }).mockResolvedValue({ data: ['managing_broker'], error: null });
  const { result } = setup();
  expect(result.current.error).toBe(false);
  await waitFor(() => expect(result.current.isManagingBroker).toBe(true));
  expect(result.current.error).toBe(false);
  expect(state.rpc).toHaveBeenCalledTimes(2);
});
it('keeps server-verified account data visible after a transient background read fails', async () => {
  const client = new QueryClient();
  client.setQueryData(userRolesQueryKey('broker-a'), ['managing_broker']);
  state.rpc.mockResolvedValue({ error: { message: 'Failed to fetch' } });
  const { result } = setup(client);
  await act(async () => { await result.current.refetch(); });
  expect(result.current.error).toBe(false);
  expect(result.current.isManagingBroker).toBe(true);
  expect(result.current.loading).toBe(false);
});
it('does not reuse cached roles after an authorization denial', async () => {
  const client = new QueryClient();
  client.setQueryData(userRolesQueryKey('broker-a'), ['super_admin']);
  state.rpc.mockResolvedValue({ error: { code: '42501' } });
  const { result } = setup(client);
  await act(async () => { await result.current.refetch(); });
  await waitFor(() => expect(result.current.error).toBe(true));
  expect(result.current.isSuperAdmin).toBe(false);
  expect(state.rpc).toHaveBeenCalledTimes(1);
});
it('never carries one account roles into a different signed-in account', async () => {
  const client = new QueryClient();
  client.setQueryData(userRolesQueryKey('broker-a'), ['super_admin']);
  state.rpc.mockReturnValue(new Promise(() => {}));
  const { result, rerender } = setup(client);
  expect(result.current.isSuperAdmin).toBe(true);
  state.user = { id: 'broker-b' };
  rerender();
  expect(result.current.isSuperAdmin).toBe(false);
  expect(result.current.loading).toBe(true);
});