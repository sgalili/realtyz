import { renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useSuperAdminGate } from './useSuperAdminGate';
const state = vi.hoisted(() => ({ superAdmin: true, loading: true, user: { id: 'admin' } as { id: string } | null }));
vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => ({ isSuperAdmin: state.superAdmin, loading: state.loading }) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: state.user }) }));
afterEach(() => { state.superAdmin = true; state.loading = true; state.user = { id: 'admin' }; });
it('enables verified account admin reads while an unrelated workspace is loading', () => {
  expect(renderHook(() => useSuperAdminGate()).result.current).toEqual({ enabled: true, uid: 'admin' });
});
it('does not enable an account without a verified admin role', () => {
  state.superAdmin = false; state.loading = false;
  expect(renderHook(() => useSuperAdminGate()).result.current.enabled).toBe(false);
});
it('does not enable reads after sign-out even if a previous role remains', () => {
  state.user = null;
  expect(renderHook(() => useSuperAdminGate()).result.current).toEqual({ enabled: false, uid: 'anon' });
});