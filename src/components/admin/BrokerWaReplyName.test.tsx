import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { BrokerWaReplyName } from './BrokerWaReplyName';

const state = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/hooks/useSuperAdminGate', () => ({ useSuperAdminGate: () => ({ enabled: true, uid: 'admin' }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: state.rpc } }));
afterEach(() => { cleanup(); state.rpc.mockReset(); });

const row = (id: string, review: 'pending' | null) => ({ broker_id: id, name: 'שרית גולן', name_key: 'גולן שרית', seen_at: '2026-12-20T10:00:00Z', review_state: review, alias_ok: !review });
const mount = (ids: string[]) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ids.map(id => <BrokerWaReplyName key={id} brokerId={id} />)}</QueryClientProvider>);

it('reads all mounted cards in one request and shows the WhatsApp name', async () => {
  state.rpc.mockResolvedValue({ data: [row('a', null)], error: null });
  mount(['a', 'b']);
  expect(await screen.findByText('שרית גולן')).toBeTruthy();
  expect(state.rpc).toHaveBeenCalledTimes(1);
  expect(state.rpc).toHaveBeenCalledWith('get_broker_wa_reply_names', { _ids: ['a', 'b'] });
  expect(screen.queryByRole('button', { name: 'להשאיר' })).toBeNull();
});

it('a flagged name offers keep and rename inline', async () => {
  state.rpc.mockImplementation(async (name: string) => name === 'get_broker_wa_reply_names' ? { data: [row('a', 'pending')], error: null } : { data: { ok: true }, error: null });
  mount(['a']);
  fireEvent.click(await screen.findByRole('button', { name: 'להשאיר' }));
  await waitFor(() => expect(state.rpc).toHaveBeenCalledWith('resolve_broker_wa_reply_name', { _broker: 'a', _name_key: 'גולן שרית', _action: 'keep' }));
  expect(screen.getByRole('button', { name: 'לעדכן שם' })).toBeTruthy();
});
