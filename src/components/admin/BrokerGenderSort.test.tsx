import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { BrokerGenderSort } from './BrokerGenderSort';

const state = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/hooks/useSuperAdminGate', () => ({ useSuperAdminGate: () => ({ enabled: true, uid: 'admin' }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: state.rpc } }));
afterEach(() => { cleanup(); state.rpc.mockReset(); });

it('shows only the automatic queue count without parentheses', async () => {
  state.rpc.mockImplementation(() => ({ abortSignal: () => Promise.resolve({ data: { processed: 0, saved: 0, skipped: 0, remaining: 7, total_pending: 19 }, error: null }) }));
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><BrokerGenderSort /></QueryClientProvider>);
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('7'));
  expect(screen.getByRole('status')).not.toHaveTextContent('(');
  expect(screen.getByRole('status')).not.toHaveTextContent('19');
});
