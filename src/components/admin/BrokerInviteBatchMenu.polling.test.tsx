import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { useInviteQueue } from './BrokerInviteBatchMenu';

const state = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('@/hooks/useSuperAdminGate', () => ({ useSuperAdminGate: () => ({ enabled: true, uid: 'admin' }) }));
vi.mock('@/lib/brokerWhatsAppRequest', () => ({ brokerWhatsAppRequest: state.call }));
vi.mock('./BrokerContactQueueCard', () => ({ usePendingInvitations: vi.fn(), useSentBrokers: vi.fn() }));
const clients: QueryClient[] = [];
afterEach(() => { cleanup(); clients.forEach(c => c.clear()); clients.length = 0; state.call.mockReset(); vi.useRealTimers(); });
function mount() {
  const client = new QueryClient(); clients.push(client);
  return renderHook(() => useInviteQueue(), { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
}
it('stops background polling after a deadline and recovers only on explicit refresh', async () => {
  state.call.mockRejectedValueOnce(new Error('deadline')).mockResolvedValue({ items: [] });
  const hook = mount();
  await waitFor(() => expect(hook.result.current.isError).toBe(true));
  vi.useFakeTimers();
  await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
  expect(state.call).toHaveBeenCalledTimes(1);
  vi.useRealTimers();
  await act(async () => { await hook.result.current.refetch(); });
  await waitFor(() => expect(hook.result.current.isSuccess).toBe(true));
  expect(state.call).toHaveBeenCalledTimes(2);
});
it('shares a fresh active queue across mounted consumers instead of restarting its load', async () => {
  state.call.mockResolvedValue({ items: [{ id: 'saved', status: 'waiting_wa' }] });
  const client = new QueryClient(); clients.push(client);
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const first = renderHook(() => useInviteQueue(), { wrapper });
  await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
  const second = renderHook(() => useInviteQueue(), { wrapper });
  expect(second.result.current.data).toEqual(first.result.current.data);
  expect(state.call).toHaveBeenCalledTimes(1);
});