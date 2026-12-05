import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { BulkBrokerWhatsAppScan } from './BulkBrokerWhatsAppScan';
const state = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@/hooks/useSuperAdminGate', () => ({ useSuperAdminGate: () => ({ enabled: true, uid: 'admin' }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: state.invoke } } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'admin' } }) }));
afterEach(() => { cleanup(); state.invoke.mockReset(); });
function mount(props: Parameters<typeof BulkBrokerWhatsAppScan>[0] = {}) {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><BulkBrokerWhatsAppScan {...props} /></QueryClientProvider>);
}
it('stores all selected IDs in one confirmed server request without browser paging', async () => {
  state.invoke.mockImplementation((_fn, { body }) => Promise.resolve({ data: body.action === 'bulk_targets' ? { brokers: [{ user_id: 'one', full_name: 'First' }, { user_id: 'two', full_name: 'Second' }] } : body.action === 'start_selected_batch' ? { batch: { id: 'batch-1', status: 'running' } } : { batch: null } }));
  mount();
  await waitFor(() => expect(screen.getByRole('button')).toBeEnabled());
  fireEvent.click(screen.getByRole('button'));
  await screen.findByRole('checkbox', { name: 'בחירת First' });
  expect(state.invoke.mock.calls.some(([, a]) => a.body.action === 'start_selected_batch')).toBe(false);
  fireEvent.click(screen.getByRole('checkbox', { name: 'בחירת Second' }));
  fireEvent.click(screen.getByRole('button', { name: 'התחלת גילוי (1)' }));
  await waitFor(() => expect(state.invoke).toHaveBeenCalledWith('broker-whatsapp-worker', { body: { action: 'start_selected_batch', broker_ids: ['one'], confirmed: true } }));
  expect(state.invoke.mock.calls.some(([, a]) => a.body.action === 'enqueue_missing')).toBe(false);
});
it('shows a green plus while running and adds selected cards without a stop control', async () => {
  state.invoke.mockImplementation((_fn, { body }) => Promise.resolve({ data: body.action === 'bulk_targets' ? { brokers: [{ user_id: 'one', full_name: 'First' }] } : body.action === 'start_selected_batch' ? { batch: { id: 'batch-1', status: 'running' } } : { batch: { id: 'batch-1', status: 'running' } } }));
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'הוספת כרטיסים חדשים לגילוי הפעיל' }));
  await screen.findByRole('checkbox', { name: 'בחירת First' });
  expect(screen.queryByRole('button', { name: /עצירת/ })).toBeNull();
  expect(state.invoke.mock.calls.some(([, a]) => a.body.action === 'cancel_batch')).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'הוספה לגילוי (1)' }));
  await waitFor(() => expect(state.invoke).toHaveBeenCalledWith('broker-whatsapp-worker', { body: { action: 'start_selected_batch', broker_ids: ['one'], confirmed: true } }));
});
it('shows the add action whenever the scanner line is active without a manual batch', async () => {
  state.invoke.mockResolvedValue({ data: { batch: null } });
  mount({ scanActive: true });
  expect(await screen.findByRole('button', { name: 'הוספת כרטיסים חדשים לגילוי הפעיל' })).toBeEnabled();
  expect(screen.queryByRole('button', { name: /עצירת/ })).toBeNull();
});
it('never cancels a saved operation on navigation or unmount', async () => {
  state.invoke.mockResolvedValue({ data: { batch: { id: 'batch-1', status: 'running' } } });
  const view = mount();
  await screen.findByRole('button', { name: 'הוספת כרטיסים חדשים לגילוי הפעיל' });
  view.unmount();
  expect(state.invoke.mock.calls.every(([, a]) => a.body.action === 'batch_status')).toBe(true);
});
it('automatically selects newly available cards when the add dialog opens', async () => {
  let rows = [{ user_id: 'one', full_name: 'First', created_at: '2026-11-29' }];
  state.invoke.mockImplementation((_fn, { body }) => Promise.resolve({ data: body.action === 'bulk_targets' ? { brokers: rows } : { batch: { id: 'batch-1', status: 'running' } } }));
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'הוספת כרטיסים חדשים לגילוי הפעיל' }));
  await screen.findByRole('checkbox', { name: 'בחירת First' });
  fireEvent.click(screen.getByRole('button', { name: 'ביטול' }));
  rows = [...rows, { user_id: 'three', full_name: 'Third', created_at: '2026-11-30' }];
  fireEvent.click(screen.getByRole('button', { name: 'הוספת כרטיסים חדשים לגילוי הפעיל' }));
  await waitFor(() => expect(screen.getByRole('checkbox', { name: 'בחירת Third' })).toHaveAttribute('aria-checked', 'true'));
  expect(screen.queryByRole('button', { name: 'כלילת כרטיסים חדשים מאז הסריקה האחרונה' })).toBeNull();
});
it('uses the same square action to reconnect and resume from the saved queue', async () => {
  const reconnect = vi.fn();
  state.invoke.mockResolvedValue({ data: { batch: { id: 'batch-1', status: 'running' } } });
  mount({ disconnected: true, onReconnect: reconnect });
  fireEvent.click(await screen.findByRole('button', { name: 'חיבור מחדש ל-Green API והמשך הגילוי מאותה נקודה' }));
  expect(reconnect).toHaveBeenCalledTimes(1);
  expect(state.invoke.mock.calls.some(([, a]) => a.body.action === 'cancel_batch')).toBe(false);
});
