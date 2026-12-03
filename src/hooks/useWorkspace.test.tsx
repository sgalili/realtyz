import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { WorkspaceProvider, useWorkspace } from './useWorkspace';
const state = vi.hoisted(() => ({ user: { id: 'admin' } as { id: string } | null, resolve: null as ((value: unknown) => void) | null, active: 'partner' }));
vi.mock('./useAuth', () => ({ useAuth: () => ({ user: state.user }) }));
vi.mock('./useAppMode', () => ({ writeAppMode: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  rpc: (name: string) => {
    if (name !== 'get_my_workspaces') return Promise.resolve({ error: null });
    const promise = new Promise(resolve => { state.resolve = resolve; });
    const chain = { order: () => chain, range: () => chain, abortSignal: () => promise };
    return chain;
  },
  from: () => ({ select: () => ({ eq: () => ({ abortSignal: () => ({ maybeSingle: async () => ({ data: { active_workspace_owner_id: state.active } }) }) }) }) }),
} }));
afterEach(() => { cleanup(); localStorage.clear(); state.user = { id: 'admin' }; state.resolve = null; state.active = 'partner'; });
it('retains a selected existing workspace beyond the first 1000 memberships', async () => {
  state.active = 'e49ac14c-0def-4518-b4f9-c7aa493a960d';
  const client = new QueryClient();
  const { result } = renderHook(() => useWorkspace(), { wrapper: ({ children }) => <QueryClientProvider client={client}><WorkspaceProvider>{children}</WorkspaceProvider></QueryClientProvider> });
  for (let page = 0; page < 2; page++) {
    await waitFor(() => expect(state.resolve).not.toBeNull());
    const resolve = state.resolve; state.resolve = null;
    await act(async () => resolve?.({ data: Array.from({ length: 500 }, (_, i) => ({ workspace_owner_id: `workspace-${page * 500 + i}`, user_id: 'admin', is_self: false })), error: null }));
  }
  await waitFor(() => expect(state.resolve).not.toBeNull());
  await act(async () => state.resolve?.({ data: [{ workspace_owner_id: state.active, user_id: 'admin', owner_full_name: 'בן לגזיאל', is_self: false }], error: null }));
  await waitFor(() => expect(result.current.activeWorkspaceId).toBe(state.active));
  expect(result.current.workspaces).toHaveLength(1001);
  expect(result.current.activeWorkspace?.owner_full_name).toBe('בן לגזיאל');
});
it('hides cached tenant data until membership is verified', async () => {
  localStorage.setItem('realtyz-workspaces-cache:admin', JSON.stringify([{ workspace_owner_id: 'old', owner_full_name: 'old admin' }]));
  localStorage.setItem('realtyz-active-workspace:admin:last', 'old');
  const client = new QueryClient();
  const { result } = renderHook(() => useWorkspace(), { wrapper: ({ children }) => <QueryClientProvider client={client}><WorkspaceProvider>{children}</WorkspaceProvider></QueryClientProvider> });
  expect(result.current.activeWorkspaceId).toBeNull();
  expect(result.current.workspaces).toEqual([]);
  await waitFor(() => expect(state.resolve).not.toBeNull());
  await act(async () => { state.resolve?.({ data: [{ workspace_owner_id: 'partner', user_id: 'admin', is_self: false }], error: null }); });
  await waitFor(() => expect(result.current.activeWorkspaceId).toBe('partner'));
});
it('discards a delayed previous-account workspace response', async () => {
  const client = new QueryClient();
  const { result, rerender } = renderHook(() => useWorkspace(), { wrapper: ({ children }) => <QueryClientProvider client={client}><WorkspaceProvider>{children}</WorkspaceProvider></QueryClientProvider> });
  await waitFor(() => expect(state.resolve).not.toBeNull());
  const old = state.resolve;
  state.user = null;
  rerender();
  await act(async () => { old?.({ data: [{ workspace_owner_id: 'admin', user_id: 'admin', is_self: true }], error: null }); });
  expect(result.current.activeWorkspaceId).toBeNull();
  expect(result.current.workspaces).toEqual([]);
});
it('keeps a validated workspace and its cached lists visible throughout a background refresh', async () => {
  const client = new QueryClient();
  const { result } = renderHook(() => useWorkspace(), { wrapper: ({ children }) => <QueryClientProvider client={client}><WorkspaceProvider>{children}</WorkspaceProvider></QueryClientProvider> });
  await waitFor(() => expect(state.resolve).not.toBeNull());
  await act(async () => state.resolve?.({ data: [{ workspace_owner_id: 'partner', user_id: 'admin', is_self: false }], error: null }));
  await waitFor(() => expect(result.current.activeWorkspaceId).toBe('partner'));
  client.setQueryData(['leads', 'admin', 'partner'], [{ id: 'existing-lead' }]);
  act(() => { void result.current.refresh(); });
  expect(result.current.activeWorkspaceId).toBe('partner');
  expect(result.current.loading).toBe(false);
  for (let attempt = 0; attempt < 3; attempt++) {
    await waitFor(() => expect(state.resolve).not.toBeNull());
    const resolve = state.resolve; state.resolve = null;
    await act(async () => resolve?.({ data: null, error: { message: 'Failed to fetch' } }));
  }
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.activeWorkspaceId).toBe('partner');
  expect(client.getQueryData(['leads', 'admin', 'partner'])).toEqual([{ id: 'existing-lead' }]);
});
it('clears cached tenant data when a background read denies membership', async () => {
  const client = new QueryClient();
  const { result } = renderHook(() => useWorkspace(), { wrapper: ({ children }) => <QueryClientProvider client={client}><WorkspaceProvider>{children}</WorkspaceProvider></QueryClientProvider> });
  await waitFor(() => expect(state.resolve).not.toBeNull());
  await act(async () => state.resolve?.({ data: [{ workspace_owner_id: 'partner', user_id: 'admin', is_self: false }], error: null }));
  await waitFor(() => expect(result.current.activeWorkspaceId).toBe('partner'));
  client.setQueryData(['leads'], ['private']);
  act(() => { void result.current.refresh(); });
  await act(async () => state.resolve?.({ data: null, error: { code: '42501' } }));
  await waitFor(() => expect(result.current.activeWorkspaceId).toBeNull());
  expect(client.getQueryData(['leads'])).toBeUndefined();
});