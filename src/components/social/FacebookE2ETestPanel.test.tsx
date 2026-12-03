import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FacebookE2ETestPanel } from './FacebookE2ETestPanel';

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), cloud: vi.fn() }));
vi.mock('@/hooks/useWorkspace', () => ({ useActiveWorkspaceOwnerId: () => 'ws' }));
vi.mock('@/hooks/useMetaPageBinding', () => ({ useMetaPageBinding: () => ({ data: { pageId: 'page-a', pageName: 'Realtyz AI' } }) }));
vi.mock('@/lib/cloudGroupDiscovery', () => ({ fetchGroupsViaCloud: mocks.cloud }));
vi.mock('@/lib/cloudSession', () => ({ getCloudSessionState: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  functions: { invoke: mocks.invoke },
  auth: { getUser: vi.fn() },
  from: () => {
    const query: Record<string, unknown> = {};
    for (const method of ['select', 'eq', 'order']) query[method] = () => query;
    query.limit = () => Promise.resolve({ data: [
      { id: 'wanted', group_name: 'קבוצה נבחרת', group_url: null, page_id: 'page-a', join_status: null, pool_status: null, is_selected: true, is_blocked: false },
      { id: 'other-page', group_name: 'קבוצה אחרת', group_url: null, page_id: 'page-b', join_status: 'joined', pool_status: 'active', is_selected: true, is_blocked: false },
      { id: 'pending', group_name: 'קבוצה ממתינה', group_url: null, page_id: null, join_status: 'pending', pool_status: 'waiting', is_selected: true, is_blocked: false },
    ], error: null });
    return query;
  },
} }));

beforeEach(() => {
  Object.defineProperty(Element.prototype, 'scrollIntoView', { value: vi.fn(), writable: true });
  localStorage.setItem('fbTestMode:ws', JSON.stringify({ enabled: true, target: null, queueRowId: null }));
  mocks.invoke.mockResolvedValue({ data: { ok: true, imported: 1, groups: [{ id: 'wanted' }] }, error: null });
});
afterEach(() => { cleanup(); localStorage.clear(); vi.clearAllMocks(); });

it('lists selected-Page imports with empty join metadata and refreshes that exact Page', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><FacebookE2ETestPanel /></QueryClientProvider>);
  fireEvent.click(await screen.findByRole('combobox'));
  expect(await screen.findByRole('option', { name: 'קבוצה נבחרת' })).toBeVisible();
  expect(screen.queryByRole('option', { name: 'קבוצה אחרת' })).not.toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'קבוצה ממתינה' })).not.toBeInTheDocument();
  fireEvent.keyDown(document.body, { key: 'Escape' });
  fireEvent.click(screen.getByRole('button', { name: 'רענון קבוצות' }));
  await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith('fb-groups-import', { body: { page_id: 'page-a' } }));
  expect(mocks.cloud).not.toHaveBeenCalled();
});
