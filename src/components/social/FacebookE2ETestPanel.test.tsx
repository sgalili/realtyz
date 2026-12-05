import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FacebookE2ETestPanel } from './FacebookE2ETestPanel';

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(), cloud: vi.fn(), session: vi.fn(), upsert: vi.fn(),
  manual: { current: null as Record<string, unknown> | null },
  role: { current: { isSuperAdmin: true, fetched: true } },
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'admin-user' } }) }));
vi.mock('@/components/demo/PublicWorkspaceProvider', () => ({ usePublicWorkspace: () => null }));
vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => mocks.role.current }));
vi.mock('@/hooks/useWorkspace', () => ({ useActiveWorkspaceOwnerId: () => 'ws' }));
vi.mock('@/hooks/useMetaPageBinding', () => ({ useMetaPageBinding: () => ({ data: { pageId: 'page-a', pageName: 'Realtyz AI' } }) }));
vi.mock('@/lib/facebookPageConnect', () => ({ callMetaPageConnect: async () => ({ bindings: [{ id: 'page-a', name: 'Page A' }, { id: 'page-b', name: 'Page B' }] }) }));
vi.mock('@/lib/cloudGroupDiscovery', () => ({ fetchGroupsViaCloud: mocks.cloud }));
vi.mock('@/lib/cloudSession', () => ({ syncGoLoginCloudSession: mocks.session }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  functions: { invoke: mocks.invoke },
  auth: { getUser: vi.fn() },
  from: () => {
    const query: Record<string, unknown> = {};
    for (const method of ['select', 'eq', 'order']) query[method] = () => query;
    query.upsert = (row: Record<string, unknown>) => {
      mocks.upsert(row);
      mocks.manual.current = row;
      query.single = () => Promise.resolve({ data: { id: 'manual-row', ...row, join_status: 'not_joined', pool_status: null, is_blocked: false }, error: null });
      return query;
    };
    query.limit = () => Promise.resolve({ data: [
      { id: 'wanted', group_name: 'קבוצה נבחרת', group_url: null, page_id: 'page-a', join_status: null, pool_status: null, is_selected: true, is_blocked: false },
      { id: 'other-page', group_name: 'קבוצה אחרת', group_url: null, page_id: 'page-b', join_status: 'joined', pool_status: 'active', is_selected: true, is_blocked: false },
      { id: 'pending', group_name: 'קבוצה ממתינה', group_url: null, page_id: null, join_status: 'pending', pool_status: 'waiting', is_selected: true, is_blocked: false },
      ...(mocks.manual.current ? [{ id: 'manual-row', ...mocks.manual.current, join_status: 'not_joined', pool_status: null, is_blocked: false }] : []),
    ], error: null });
    return query;
  },
} }));

beforeEach(() => {
  Object.defineProperty(Element.prototype, 'scrollIntoView', { value: vi.fn(), writable: true });
  localStorage.setItem('fbTestMode:ws', JSON.stringify({ enabled: true, target: null, queueRowId: null }));
  mocks.invoke.mockResolvedValue({ data: { ok: true, imported: 1, groups: [{ id: 'wanted' }] }, error: null });
  mocks.session.mockResolvedValue({ workerReady: false, active: false });
  mocks.cloud.mockResolvedValue([]);
  mocks.manual.current = null;
  mocks.role.current = { isSuperAdmin: true, fetched: true };
});
afterEach(() => { cleanup(); localStorage.clear(); vi.clearAllMocks(); });

it('hides the entire test card from non-Super-Admin users without starting panel work', () => {
  mocks.role.current = { isSuperAdmin: false, fetched: true };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><FacebookE2ETestPanel /></QueryClientProvider>);
  expect(screen.queryByText('מצב בדיקה לחשבון וקבוצה אחת')).not.toBeInTheDocument();
  expect(mocks.cloud).not.toHaveBeenCalled();
  expect(mocks.session).not.toHaveBeenCalled();
});

it('lists imports from all connected Pages and refreshes only through the cloud session', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><FacebookE2ETestPanel /></QueryClientProvider>);
  fireEvent.click(await screen.findByRole('combobox'));
  expect(await screen.findByRole('option', { name: 'קבוצה נבחרת · Page A' })).toBeVisible();
  expect(screen.getByRole('option', { name: 'קבוצה אחרת · Page B' })).toBeVisible();
  expect(screen.queryByRole('option', { name: 'קבוצה ממתינה' })).not.toBeInTheDocument();
  fireEvent.keyDown(document.body, { key: 'Escape' });
  fireEvent.click(screen.getByRole('button', { name: 'רענון קבוצות' }));
  await waitFor(() => expect(mocks.cloud).toHaveBeenCalledWith('', expect.objectContaining({ syncMemberships: true })));
  expect(mocks.invoke).not.toHaveBeenCalledWith('fb-groups-import', expect.anything());
});

it('enables and starts a test from the dropdown without a post textarea or group scan', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><FacebookE2ETestPanel /></QueryClientProvider>);
  const runButton = screen.getByRole('button', { name: 'הרצת בדיקה' });
  expect(runButton).toBeDisabled();
  expect(screen.queryByPlaceholderText('תוכן פוסט הבדיקה')).not.toBeInTheDocument();
  fireEvent.click(await screen.findByRole('combobox'));
  fireEvent.click(await screen.findByRole('option', { name: 'קבוצה נבחרת · Page A' }));
  expect(runButton).toBeEnabled();
  fireEvent.click(runButton);
  await waitFor(() => expect(mocks.session).toHaveBeenCalled());
  expect(mocks.cloud).not.toHaveBeenCalled();
});

it('adds and selects a pasted group link without waiting for cloud scanning', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><FacebookE2ETestPanel /></QueryClientProvider>);
  await screen.findByRole('combobox');
  fireEvent.click(screen.getByRole('button', { name: 'הוספת קבוצת בדיקה באמצעות קישור' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'קישור קבוצת פייסבוק' }), {
    target: { value: 'https://www.facebook.com/groups/123456789' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'הוספה ובחירה' }));
  await waitFor(() => expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({
    group_id: 'manual:123456789',
    group_url: 'https://www.facebook.com/groups/123456789',
    source: 'manual_test',
  })));
  expect(await screen.findByText('יעד נעול: קבוצה 123456789')).toBeVisible();
  expect(screen.getByRole('button', { name: 'הרצת בדיקה' })).toBeEnabled();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(mocks.cloud).not.toHaveBeenCalled();
});
