import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { BrokerGenderSort } from './BrokerGenderSort';

const state = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/hooks/useSuperAdminGate', () => ({ useSuperAdminGate: () => ({ enabled: true, uid: 'admin' }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: state.rpc } }));
vi.mock('./BrokerContactQueueCard', () => ({ usePendingInvitations: () => ({ isLoading: false, data: { brokers: [
  { user_id: 'a', full_name: 'דנה', gender: null }, { user_id: 'b', full_name: 'יוסי', gender: 'male' }, { user_id: 'c', full_name: 'טל', gender: null }, { user_id: 'd', full_name: 'חברה', gender: null, is_developer: true },
] } }) }));
afterEach(() => { cleanup(); state.rpc.mockReset(); });

it('counts every broker card still without a gender', async () => {
  state.rpc.mockImplementation(() => ({ abortSignal: () => Promise.resolve({ data: { processed: 0, saved: 0, skipped: 0, remaining: 7, total_pending: 19 }, error: null }) }));
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><BrokerGenderSort /></QueryClientProvider>);
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('2'));
  expect(screen.getByRole('status')).not.toHaveTextContent('(');
  expect(screen.getByRole('status')).not.toHaveTextContent('7');
});
